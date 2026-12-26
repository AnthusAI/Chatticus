import { KanbusApi } from "@kanbus/cdk";
import * as cdk from "aws-cdk-lib";
import * as cloudwatch from "aws-cdk-lib/aws-cloudwatch";
import * as cloudwatchActions from "aws-cdk-lib/aws-cloudwatch-actions";
import * as dynamodb from "aws-cdk-lib/aws-dynamodb";
import * as events from "aws-cdk-lib/aws-events";
import * as eventsTargets from "aws-cdk-lib/aws-events-targets";
import * as iam from "aws-cdk-lib/aws-iam";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as lambdaEventSources from "aws-cdk-lib/aws-lambda-event-sources";
import * as lambdaNodejs from "aws-cdk-lib/aws-lambda-nodejs";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as sns from "aws-cdk-lib/aws-sns";
import * as sqs from "aws-cdk-lib/aws-sqs";
import * as ssm from "aws-cdk-lib/aws-ssm";
import * as path from "path";
import { Construct } from "constructs";
import {
  ALARM_PERIOD,
  ChatticusAlarmTopic,
  FRONT_DOOR_5XX_THRESHOLD,
  MODEL_KEY_PROBE_INTERVAL_MINUTES,
  OPERATOR_POLICY_UNAVAILABLE_THRESHOLD,
  TURN_FAILURE_SHARE_MINIMUM_FAILED_TURNS,
  TURN_FAILURE_SHARE_THRESHOLD,
  TURN_FAILURE_SHARE_WINDOW,
  TURN_QUEUE_OLDEST_MESSAGE_SECONDS,
  createChatticusAlarm,
} from "./alarms";
import { readAlarmNotificationEmail } from "./budgets-config";
import {
  CHANNELS_EVENT_BUS_NAME,
  ChatticusCloudEnvironment,
  KANBUS_BOARD_ENVIRONMENTS,
  ENVIRONMENT_HOSTNAMES,
  MAIL_DOMAINS,
  channelsCorrelatorSecretParameterName,
  mailConfigurationSetName,
  mailEnabled,
  integrationTestParameterPrefix,
  invokeKeySecretArnParameterName,
  modelGatewaySigningKeyParameterName,
  operatorKeyParameterName,
  awsOutboundIssuerParameterName,
  openAiApiKeyParameterName,
  openAiFederationSubjectsParameterName,
  openAiIdentityProviderIdParameterName,
  openAiServiceAccountIdParameterName,
  signupModeForEnvironment,
  webParameterPrefix,
} from "./environments";
import {
  computerHostStartEcsConfig,
  computerOwnerStartConfig,
  wireComputerStarterEcsRunTask,
  wireComputerStarterOwnerRunTask,
} from "./computer-host-start";
import { GeneratedSecureString } from "./generated-secure-string";
import { OutboundWebIdentityFederation } from "./outbound-web-identity-federation";
import { CHATTICUS_LOG_RETENTION } from "./log-retention";
import { frontDoorSnapshotPolicyStatements } from "./owner-role-policy";

export const CREATE_REQUIRE_BANNER =
  'import { createRequire as topLevelCreateRequire } from "module"; ' +
  "const require = topLevelCreateRequire(import.meta.url);";

const DEAD_LETTER_MAX_RECEIVE_COUNT = 5;

/** Days an archived bot board is kept before the Kanbus sweeper purges it; docs/BOT_BOARDS.md section 11 (f). */
const KANBUS_ARCHIVE_RETENTION_DAYS = 30;

/** Length of the generated model gateway signing key; the token code requires at least 32. */
export const MODEL_GATEWAY_SIGNING_KEY_LENGTH = 64;

/** Length of the generated secret that keys the plus-tag hash of external channel mail; at least 32. */
export const CHANNELS_CORRELATOR_SECRET_LENGTH = 64;

/** Local secondary indexes of the Pi session table; mirrors PI_SESSION_TABLE_KEYS in conversation/src/storage/table-definition.ts. */
export const CONVERSATIONS_TABLE_LOCAL_SECONDARY_INDEXES = [
  { indexName: "l1-index", attributeName: "l1" },
  { indexName: "l2-index", attributeName: "l2" },
  { indexName: "l3-index", attributeName: "l3" },
] as const;

/** Properties of the TypeScript conversation control plane stack. */
export interface ControlPlaneStackProps extends cdk.StackProps {
  chatticusEnvironment: ChatticusCloudEnvironment;
  /** The existing Messaging table of the thin-turn stack, shared unchanged. */
  messagingTable: dynamodb.ITable;
}

/**
 * The conversation infrastructure: the Pi session table and bucket, the three
 * job queues with dead-letter queues, and the FrontDoor, TurnExecutor,
 * TurnProbe and ComputerStarter Lambdas. CloudFront fronts /api/* with the
 * FrontDoor function URL.
 */
const OWNER_BROKER_FAULT_CONTEXT_VALUES = ["none", "deny_supervisor_renewal", "deny_turn_renewal"];
const OWNER_BROKER_CREDENTIAL_SECONDS_MINIMUM = 900;
const OWNER_BROKER_CREDENTIAL_SECONDS_MAXIMUM = 3600;

/**
 * The development fault switch of the owner credential broker (docs/OWNER_CREDENTIAL_RENEWAL.md, R22, gates G1 and G2).
 * The CDK context ownerBrokerFault and ownerBrokerCredentialSeconds is accepted for the development environment only:
 * any value for another environment fails synthesis and names the switch. The two broker variables it returns are the only
 * place infra/lib names them, and nothing is returned unless a context value asks for a fault.
 */
function ownerBrokerFaultVariablesFromContext(scope: Construct, environmentName: ChatticusCloudEnvironment): Record<string, string> {
  const faultContext = scope.node.tryGetContext("ownerBrokerFault");
  const secondsContext = scope.node.tryGetContext("ownerBrokerCredentialSeconds");
  if (faultContext === undefined && secondsContext === undefined) return {};
  if (environmentName !== "development") {
    throw new Error(
      `The broker fault switch (ownerBrokerFault, ownerBrokerCredentialSeconds) exists in the development environment only; it is set for ${environmentName}.`,
    );
  }
  const variables: Record<string, string> = {};
  if (faultContext !== undefined) {
    const fault = String(faultContext);
    if (!OWNER_BROKER_FAULT_CONTEXT_VALUES.includes(fault)) {
      throw new Error(`ownerBrokerFault must be one of ${OWNER_BROKER_FAULT_CONTEXT_VALUES.join(", ")}.`);
    }
    if (fault !== "none") variables.CHATTICUS_OWNER_BROKER_FAULT = fault;
  }
  if (secondsContext !== undefined) {
    const secondsText = String(secondsContext);
    const seconds = Number(secondsText);
    if (
      !/^\d+$/.test(secondsText) ||
      seconds < OWNER_BROKER_CREDENTIAL_SECONDS_MINIMUM ||
      seconds > OWNER_BROKER_CREDENTIAL_SECONDS_MAXIMUM
    ) {
      throw new Error(
        `ownerBrokerCredentialSeconds must be a whole number from ${OWNER_BROKER_CREDENTIAL_SECONDS_MINIMUM} to ${OWNER_BROKER_CREDENTIAL_SECONDS_MAXIMUM}.`,
      );
    }
    variables.CHATTICUS_OWNER_BROKER_CREDENTIAL_SECONDS = secondsText;
  }
  return variables;
}

export class ControlPlaneStack extends cdk.Stack {
  readonly conversationsTable: dynamodb.Table;
  readonly piSessionsBucket: s3.Bucket;
  readonly turnRunsQueue: sqs.Queue;
  readonly turnProbesQueue: sqs.Queue;
  readonly computerStartJobsQueue: sqs.Queue;
  /** Where a request to erase one message, or to finish the erasures that waited on a turn, is sent. */
  readonly messageErasureQueue: sqs.Queue;
  /** The topic every alarm of this environment notifies. */
  readonly alarmTopic: sns.Topic;
  readonly frontDoorFunction: lambdaNodejs.NodejsFunction;
  readonly frontDoorFunctionUrl: lambda.FunctionUrl;
  readonly turnExecutorFunction: lambdaNodejs.NodejsFunction;
  readonly turnProbeFunction: lambdaNodejs.NodejsFunction;
  readonly computerStarterFunction: lambdaNodejs.NodejsFunction;
  readonly messageErasureFunction: lambdaNodejs.NodejsFunction;
  /** Where mail is enabled (development): keys the plus-tag hash. Read by the FrontDoor only. */
  readonly channelsCorrelatorSecret?: GeneratedSecureString;
  /** Development only: signs the per-turn model gateway tokens. */
  readonly modelGatewaySigningKey?: GeneratedSecureString;
  /** Development only, and only once ChatticusComputers has the owner task: the assumable ceiling for one Pi session owner. */
  readonly computerOwnerScopedRole?: iam.Role;
  /** Development only, with the scoped role: the assumable ceiling for the supervisor of the organization computer. */
  readonly computerSupervisorRole?: iam.Role;
  /** Development only, with the scoped role: the only principal that assumes the two owner roles; the Front Door invokes it. */
  readonly ownerCredentialBrokerFunction?: lambdaNodejs.NodejsFunction;
  /** Only in the environments of KANBUS_BOARD_ENVIRONMENTS: this environment's own Kanbus board service. */
  readonly kanbusApi?: KanbusApi;

  constructor(scope: Construct, id: string, props: ControlPlaneStackProps) {
    super(scope, id, props);

    const environmentName = props.chatticusEnvironment;
    const isDevelopment = environmentName === "development";
    const dataRetention = isDevelopment ? cdk.RemovalPolicy.DESTROY : cdk.RemovalPolicy.RETAIN;
    const messagingTable = props.messagingTable;
    const ownerBrokerFaultVariables = ownerBrokerFaultVariablesFromContext(this, environmentName);

    const conversationsTable = new dynamodb.Table(this, "Conversations", {
      partitionKey: { name: "pk", type: dynamodb.AttributeType.STRING },
      sortKey: { name: "sk", type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.RETAIN,
      deletionProtection: true,
      pointInTimeRecoverySpecification: { pointInTimeRecoveryEnabled: true },
    });
    for (const index of CONVERSATIONS_TABLE_LOCAL_SECONDARY_INDEXES) {
      conversationsTable.addLocalSecondaryIndex({
        indexName: index.indexName,
        sortKey: { name: index.attributeName, type: dynamodb.AttributeType.STRING },
        projectionType: dynamodb.ProjectionType.ALL,
      });
    }
    this.conversationsTable = conversationsTable;

    const piSessionsBucket = new s3.Bucket(this, "PiSessions", {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      enforceSSL: true,
      versioned: true,
      removalPolicy: dataRetention,
      autoDeleteObjects: isDevelopment,
    });
    piSessionsBucket.addLifecycleRule({
      noncurrentVersionExpiration: cdk.Duration.days(30),
    });
    this.piSessionsBucket = piSessionsBucket;

    const queueWithDeadLetter = (queueId: string, visibilityTimeoutSeconds: number): sqs.Queue => {
      const deadLetterQueue = new sqs.Queue(this, `${queueId}DeadLetter`, {
        retentionPeriod: cdk.Duration.days(14),
        removalPolicy: dataRetention,
      });
      return new sqs.Queue(this, queueId, {
        visibilityTimeout: cdk.Duration.seconds(visibilityTimeoutSeconds),
        removalPolicy: dataRetention,
        deadLetterQueue: {
          queue: deadLetterQueue,
          maxReceiveCount: DEAD_LETTER_MAX_RECEIVE_COUNT,
        },
      });
    };
    const turnRunsQueue = queueWithDeadLetter("TurnRuns", 1800);
    const turnProbesQueue = queueWithDeadLetter("TurnProbes", 360);
    const computerStartJobsQueue = queueWithDeadLetter("ComputerStartJobs", 360);
    this.turnRunsQueue = turnRunsQueue;
    this.turnProbesQueue = turnProbesQueue;
    this.computerStartJobsQueue = computerStartJobsQueue;
    const messageErasureQueue = queueWithDeadLetter("MessageErasureJobs", 300);
    this.messageErasureQueue = messageErasureQueue;

    const openAiParameterName = openAiApiKeyParameterName(environmentName);
    const openAiParameter = ssm.StringParameter.fromSecureStringParameterAttributes(
      this,
      "OpenAiKey",
      { parameterName: openAiParameterName },
    );
    const openAiIdentityProviderParameterName = openAiIdentityProviderIdParameterName(environmentName);
    const openAiServiceAccountParameterName = openAiServiceAccountIdParameterName(environmentName);
    const openAiEnvironment = {
      OPENAI_API_KEY_PARAMETER: openAiParameterName,
      OPENAI_IDENTITY_PROVIDER_ID_PARAMETER: openAiIdentityProviderParameterName,
      OPENAI_SERVICE_ACCOUNT_ID_PARAMETER: openAiServiceAccountParameterName,
    };
    new OutboundWebIdentityFederation(this, "OutboundWebIdentityFederation", {
      issuerParameterName: awsOutboundIssuerParameterName(environmentName),
    });
    const openAiFederationRoleArns: string[] = [];
    const grantOpenAiKeyRead = (target: lambdaNodejs.NodejsFunction): void => {
      openAiFederationRoleArns.push(target.role!.roleArn);
      openAiParameter.grantRead(target);
      target.addToRolePolicy(
        new iam.PolicyStatement({
          actions: ["ssm:GetParameter"],
          resources: [openAiIdentityProviderParameterName, openAiServiceAccountParameterName].map(
            (name) => `arn:aws:ssm:${this.region}:${this.account}:parameter${name}`,
          ),
        }),
      );
      target.addToRolePolicy(
        new iam.PolicyStatement({
          actions: ["sts:GetWebIdentityToken"],
          resources: ["*"],
          conditions: {
            "ForAllValues:StringEquals": { "sts:IdentityTokenAudience": ["https://api.openai.com/v1"] },
            Null: { "sts:IdentityTokenAudience": "false" },
            NumericLessThanEquals: { "sts:DurationSeconds": 300 },
            StringEquals: { "sts:SigningAlgorithm": "ES384" },
          },
        }),
      );
      target.addToRolePolicy(
        new iam.PolicyStatement({
          actions: ["ssm:GetParameter"],
          resources: [
            `arn:aws:ssm:${this.region}:${this.account}:parameter${openAiParameterName}`,
          ],
        }),
      );
    };

    const sharedEnvironment: Record<string, string> = {
      CHATTICUS_ENVIRONMENT: environmentName,
      CHATTICUS_MESSAGING_TABLE: messagingTable.tableName,
      CHATTICUS_CONVERSATIONS_TABLE: conversationsTable.tableName,
      CHATTICUS_PI_SESSIONS_BUCKET: piSessionsBucket.bucketName,
      CHATTICUS_TURN_RUNS_QUEUE_URL: turnRunsQueue.queueUrl,
      CHATTICUS_TURN_PROBES_QUEUE_URL: turnProbesQueue.queueUrl,
      CHATTICUS_COMPUTER_STARTS_QUEUE_URL: computerStartJobsQueue.queueUrl,
      CHATTICUS_MESSAGE_ERASURE_QUEUE_URL: messageErasureQueue.queueUrl,
    };

    const lambdasRoot = path.join(__dirname, "../../conversation/src/lambdas");
    const nodeFunction = (
      functionId: string,
      entryFile: string,
      memorySize: number,
      timeoutSeconds: number,
      description: string,
      environment: Record<string, string>,
    ): lambdaNodejs.NodejsFunction =>
      new lambdaNodejs.NodejsFunction(this, functionId, {
        entry: path.join(lambdasRoot, entryFile),
        handler: "handler",
        runtime: lambda.Runtime.NODEJS_22_X,
        architecture: lambda.Architecture.ARM_64,
        memorySize,
        timeout: cdk.Duration.seconds(timeoutSeconds),
        logRetention: CHATTICUS_LOG_RETENTION,
        description,
        environment,
        bundling: {
          format: lambdaNodejs.OutputFormat.ESM,
          target: "node22",
          mainFields: ["module", "main"],
          sourceMap: true,
          banner: CREATE_REQUIRE_BANNER,
          externalModules: [],
          nodeModules: ["@aws/dogwood-wasm"],
        },
      });

    const webPrefix = webParameterPrefix(environmentName);
    const integrationPrefix = integrationTestParameterPrefix(environmentName);
    const cognitoUserPoolIdParameterName = `${webPrefix}/cognito-user-pool-id`;
    const cognitoAppClientIdParameterName = `${webPrefix}/cognito-app-client-id`;
    const integrationTestEnabled = environmentName !== "production";
    const parameterArn = (parameterName: string): string =>
      `arn:aws:ssm:${this.region}:${this.account}:parameter${parameterName}`;

    const integrationTestAllowedRoleArn = this.node.tryGetContext("integrationTestAllowedRoleArn");
    if (
      integrationTestEnabled &&
      typeof integrationTestAllowedRoleArn === "string" &&
      integrationTestAllowedRoleArn !== ""
    ) {
      new ssm.StringParameter(this, "IntegrationTestAllowedRoleArnParameter", {
        parameterName: `${integrationPrefix}/allowed-role-arn`,
        stringValue: integrationTestAllowedRoleArn,
        description: `Allowed IAM role for ${environmentName} integration-test session exchange.`,
      });
    }

    const invokeKeySecretArn = ssm.StringParameter.valueForStringParameter(
      this,
      invokeKeySecretArnParameterName(environmentName),
    );
    const operatorKeyParameterNameValue = operatorKeyParameterName(environmentName);
    const operatorKeyParameterArn = parameterArn(operatorKeyParameterNameValue);

    const frontDoorFunction = nodeFunction(
      "FrontDoor",
      "front-door.ts",
      512,
      900,
      "TypeScript front door: Hono with turn-scoped SSE through a RESPONSE_STREAM Function URL.",
      {
        ...sharedEnvironment,
        ...openAiEnvironment,
        CHATTICUS_SIGNUP_MODE: signupModeForEnvironment(environmentName),
        CHATTICUS_COGNITO_USER_POOL_ID_PARAMETER: cognitoUserPoolIdParameterName,
        CHATTICUS_COGNITO_APP_CLIENT_ID_PARAMETER: cognitoAppClientIdParameterName,
        CHATTICUS_INVOKE_KEY_SECRET_ARN: invokeKeySecretArn,
        CHATTICUS_OPERATOR_KEY_PARAMETER_NAME: operatorKeyParameterNameValue,
        CHATTICUS_DEPLOYMENT_AWS_ACCOUNT_ID: this.account,
        ...(integrationTestEnabled ? { CHATTICUS_INTEGRATION_TEST_ENABLED: "true" } : {}),
      },
    );
    grantOpenAiKeyRead(frontDoorFunction);
    frontDoorFunction.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ["ssm:GetParameter"],
        resources: [
          parameterArn(cognitoUserPoolIdParameterName),
          parameterArn(cognitoAppClientIdParameterName),
          ...(integrationTestEnabled ? [parameterArn(`${integrationPrefix}/*`)] : []),
        ],
      }),
    );
    frontDoorFunction.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ["secretsmanager:GetSecretValue"],
        resources: [invokeKeySecretArn],
      }),
    );
    frontDoorFunction.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ["ssm:GetParameter"],
        resources: [operatorKeyParameterArn],
      }),
    );
    frontDoorFunction.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ["sts:AssumeRole"],
        resources: ["arn:aws:iam::*:role/ChatticusOrganizationComputerRole"],
      }),
    );
    messagingTable.grantReadWriteData(frontDoorFunction);
    turnRunsQueue.grantSendMessages(frontDoorFunction);
    turnProbesQueue.grantSendMessages(frontDoorFunction);
    computerStartJobsQueue.grantSendMessages(frontDoorFunction);
    this.frontDoorFunction = frontDoorFunction;
    this.frontDoorFunctionUrl = frontDoorFunction.addFunctionUrl({
      authType: lambda.FunctionUrlAuthType.NONE,
      invokeMode: lambda.InvokeMode.RESPONSE_STREAM,
    });

    const turnExecutorFunction = nodeFunction(
      "TurnExecutor",
      "turn-executor.ts",
      1024,
      300,
      "SQS TurnRuns consumer: the Pi session owner for one turn.",
      { ...sharedEnvironment, ...openAiEnvironment },
    );
    grantOpenAiKeyRead(turnExecutorFunction);
    messagingTable.grantReadWriteData(turnExecutorFunction);
    conversationsTable.grantReadWriteData(turnExecutorFunction);
    piSessionsBucket.grantReadWrite(turnExecutorFunction);
    turnRunsQueue.grantSendMessages(turnExecutorFunction);
    turnProbesQueue.grantSendMessages(turnExecutorFunction);
    computerStartJobsQueue.grantSendMessages(turnExecutorFunction);
    messageErasureQueue.grantSendMessages(turnExecutorFunction);
    turnExecutorFunction.addEventSource(
      new lambdaEventSources.SqsEventSource(turnRunsQueue, { batchSize: 1 }),
    );
    this.turnExecutorFunction = turnExecutorFunction;

    const turnProbeFunction = nodeFunction(
      "TurnProbe",
      "turn-probe.ts",
      256,
      60,
      "SQS TurnProbes consumer: deadline checks and turn recovery.",
      sharedEnvironment,
    );
    messagingTable.grantReadWriteData(turnProbeFunction);
    conversationsTable.grantReadData(turnProbeFunction);
    piSessionsBucket.grantRead(turnProbeFunction);
    turnRunsQueue.grantSendMessages(turnProbeFunction);
    turnProbesQueue.grantSendMessages(turnProbeFunction);
    computerStartJobsQueue.grantSendMessages(turnProbeFunction);
    turnProbeFunction.addEventSource(
      new lambdaEventSources.SqsEventSource(turnProbesQueue, { batchSize: 1 }),
    );
    this.turnProbeFunction = turnProbeFunction;


    const messageErasureFunction = nodeFunction(
      "MessageErasure",
      "message-erasure.ts",
      512,
      300,
      "Erases a deleted message: tombstones its record row, empties mailboxes, drops the bot sessions that held its text, and sweeps what its answers left in turn events and computer actions.",
      sharedEnvironment,
    );
    const onlyLeadingKeys = (...patterns: string[]) => ({ "ForAllValues:StringLike": { "dynamodb:LeadingKeys": patterns } });
    const messagingStatement = (actions: string[], ...leadingKeys: string[]) =>
      new iam.PolicyStatement({
        actions: actions.map((action) => `dynamodb:${action}`),
        resources: [messagingTable.tableArn],
        conditions: onlyLeadingKeys(...leadingKeys),
      });
    messageErasureFunction.addToRolePolicy(messagingStatement(["GetItem", "Query", "UpdateItem", "DeleteItem"], "*#channel#*"));
    messageErasureFunction.addToRolePolicy(messagingStatement(["DeleteItem"], "MB#*"));
    messageErasureFunction.addToRolePolicy(messagingStatement(["GetItem", "Query", "PutItem", "DeleteItem"], "*#turn#*"));
    messageErasureFunction.addToRolePolicy(messagingStatement(["Query", "PutItem", "DeleteItem"], "ERASURE#pending"));
    messageErasureFunction.addToRolePolicy(messagingStatement(["UpdateItem"], "*#computer#actions"));
    messageErasureFunction.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ["dynamodb:GetItem", "dynamodb:BatchGetItem", "dynamodb:Query", "dynamodb:BatchWriteItem"],
        resources: [conversationsTable.tableArn, `${conversationsTable.tableArn}/index/*`],
        conditions: onlyLeadingKeys("PI#*"),
      }),
    );
    messageErasureFunction.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ["s3:GetObject", "s3:DeleteObject", "s3:DeleteObjectVersion"],
        resources: [piSessionsBucket.arnForObjects("conversations/*")],
      }),
    );
    messageErasureFunction.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ["s3:ListBucket", "s3:ListBucketVersions"],
        resources: [piSessionsBucket.bucketArn],
      }),
    );
    messageErasureFunction.addEventSource(new lambdaEventSources.SqsEventSource(messageErasureQueue, { batchSize: 1 }));
    new events.Rule(this, "MessageErasureSweep", {
      description: "Finishes the erasures that waited for a turn to end.",
      schedule: events.Schedule.rate(cdk.Duration.minutes(1)),
      targets: [new eventsTargets.LambdaFunction(messageErasureFunction)],
    });
    this.messageErasureFunction = messageErasureFunction;

    const computerStarterFunction = nodeFunction(
      "ComputerStarter",
      "computer-starter.ts",
      256,
      60,
      "SQS ComputerStartJobs consumer: starts the computer host for a parked turn.",
      {
        ...sharedEnvironment,
        CHATTICUS_DEPLOYMENT_AWS_ACCOUNT_ID: this.account,
        CHATTICUS_FRONT_DOOR_URL: this.frontDoorFunctionUrl.url,
        CHATTICUS_INVOKE_KEY_SECRET_ARN: invokeKeySecretArn,
      },
    );
    computerStarterFunction.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ["secretsmanager:GetSecretValue"],
        resources: [invokeKeySecretArn],
      }),
    );
    messagingTable.grantReadWriteData(computerStarterFunction);
    turnRunsQueue.grantSendMessages(computerStarterFunction);
    turnProbesQueue.grantSendMessages(computerStarterFunction);
    computerStarterFunction.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ["sts:AssumeRole"],
        resources: ["arn:aws:iam::*:role/ChatticusOrganizationComputerRole"],
      }),
    );
    computerStarterFunction.addEventSource(
      new lambdaEventSources.SqsEventSource(computerStartJobsQueue, {
        batchSize: 1,
        reportBatchItemFailures: true,
      }),
    );
    this.computerStarterFunction = computerStarterFunction;

    if (KANBUS_BOARD_ENVIRONMENTS.includes(environmentName)) {
      const kanbusApi = new KanbusApi(this, "Kanbus", {
        environmentName,
        archiveRetentionDays: KANBUS_ARCHIVE_RETENTION_DAYS,
        servicePrincipals: [
          { role: frontDoorFunction.role!, tenants: "*", provision: true, delegateActor: true },
          { role: turnExecutorFunction.role!, tenants: "*", provision: false, delegateActor: true },
        ],
      });
      for (const target of [frontDoorFunction, turnExecutorFunction]) {
        target.addEnvironment("CHATTICUS_KANBUS_API_URL", kanbusApi.serviceApiUrl!);
      }
      this.kanbusApi = kanbusApi;
    }

    if (mailEnabled(environmentName)) {
      const channelsCorrelatorSecret = new GeneratedSecureString(this, "ChannelsCorrelatorSecretParameter", {
        parameterName: channelsCorrelatorSecretParameterName(environmentName),
        valueLength: CHANNELS_CORRELATOR_SECRET_LENGTH,
        description:
          "Keys the plus-tag hash that lets a mail reply find its thread when a mail client drops every header. Read by the FrontDoor only.",
      });
      frontDoorFunction.node.addDependency(channelsCorrelatorSecret);
      frontDoorFunction.addToRolePolicy(
        new iam.PolicyStatement({
          actions: ["ssm:GetParameter"],
          resources: [channelsCorrelatorSecret.parameterArn],
        }),
      );
      frontDoorFunction.addEnvironment("CHATTICUS_CHANNELS_CORRELATOR_SECRET_PARAMETER_NAME", channelsCorrelatorSecret.parameterName);
      frontDoorFunction.addEnvironment("CHATTICUS_CHANNELS_CONFIGURATION_SET_NAME", mailConfigurationSetName(environmentName));
      frontDoorFunction.addEnvironment("CHATTICUS_CHANNELS_WEB_APP_BASE_URL", `https://${ENVIRONMENT_HOSTNAMES[environmentName].siteDomain}`);
      for (const target of [frontDoorFunction, turnExecutorFunction]) {
        target.addEnvironment("CHATTICUS_CHANNELS_MAIL_DOMAIN", MAIL_DOMAINS[environmentName]);
        target.addEnvironment("CHATTICUS_CHANNELS_EVENT_BUS_NAME", CHANNELS_EVENT_BUS_NAME);
        target.addEnvironment("CHATTICUS_CHANNELS_KILL_SWITCH", "released");
      }
      turnExecutorFunction.addToRolePolicy(
        new iam.PolicyStatement({
          actions: ["events:PutEvents"],
          resources: [
            cdk.Stack.of(this).formatArn({
              service: "events",
              resource: "event-bus",
              resourceName: CHANNELS_EVENT_BUS_NAME,
            }),
          ],
        }),
      );
      this.channelsCorrelatorSecret = channelsCorrelatorSecret;
    }

    {
      const modelGatewaySigningKey = new GeneratedSecureString(this, "ModelGatewaySigningKeyParameter", {
        parameterName: modelGatewaySigningKeyParameterName(environmentName),
        valueLength: MODEL_GATEWAY_SIGNING_KEY_LENGTH,
        description:
          "Signs the short-lived per-turn tokens the model gateway accepts. Read by the FrontDoor, the ComputerStarter and the OwnerCredentialBroker only.",
      });
      for (const target of [frontDoorFunction, computerStarterFunction]) {
        target.node.addDependency(modelGatewaySigningKey);
        target.addToRolePolicy(
          new iam.PolicyStatement({
            actions: ["ssm:GetParameter"],
            resources: [modelGatewaySigningKey.parameterArn],
          }),
        );
        target.addEnvironment(
          "CHATTICUS_MODEL_GATEWAY_SIGNING_KEY_PARAMETER_NAME",
          modelGatewaySigningKey.parameterName,
        );
      }
      this.modelGatewaySigningKey = modelGatewaySigningKey;
    }
    const computerHostStart = computerHostStartEcsConfig(this, environmentName);
    if (computerHostStart !== undefined) {
      wireComputerStarterEcsRunTask(
        computerStarterFunction,
        cdk.Stack.of(this),
        computerHostStart,
      );
      const computerOwnerStart = computerOwnerStartConfig(this, environmentName);
      if (computerOwnerStart === undefined && !isDevelopment) {
        throw new Error(
          `The ${environmentName} control plane needs the owner task outputs of its Computers stack to start computers. Deploy that stack first, or pass -c computerHostStart=noop to deploy without computers.`,
        );
      }
      if (computerOwnerStart !== undefined) {
        const signingKey = this.modelGatewaySigningKey;
        if (signingKey === undefined) {
          throw new Error("The owner credential broker needs the model gateway signing key, which the control plane creates.");
        }
        const credentialBrokerFunction = nodeFunction(
          "OwnerCredentialBroker",
          "owner-credential-broker.ts",
          256,
          15,
          "Owner credential broker: the only principal that assumes the supervisor and per-turn roles and signs the owner tokens.",
          {
            CHATTICUS_MODEL_GATEWAY_SIGNING_KEY_PARAMETER_NAME: signingKey.parameterName,
            CHATTICUS_ENVIRONMENT: environmentName,
            ...ownerBrokerFaultVariables,
          },
        );
        credentialBrokerFunction.node.addDependency(signingKey);
        credentialBrokerFunction.addToRolePolicy(
          new iam.PolicyStatement({
            actions: ["ssm:GetParameter"],
            resources: [signingKey.parameterArn],
          }),
        );
        const ownerRoles = wireComputerStarterOwnerRunTask(
          computerStarterFunction,
          cdk.Stack.of(this),
          computerHostStart,
          computerOwnerStart,
          { messagingTable, conversationsTable, piSessionsBucket },
          credentialBrokerFunction,
        );
        this.computerOwnerScopedRole = ownerRoles.scopedRole;
        this.computerSupervisorRole = ownerRoles.supervisorRole;
        this.ownerCredentialBrokerFunction = credentialBrokerFunction;
        credentialBrokerFunction.grantInvoke(frontDoorFunction);
        frontDoorFunction.addEnvironment(
          "CHATTICUS_OWNER_CREDENTIAL_BROKER_FUNCTION_NAME",
          credentialBrokerFunction.functionName,
        );
        const snapshotBucketArn = `arn:aws:s3:::${computerOwnerStart.snapshotBucketName}`;
        for (const statement of frontDoorSnapshotPolicyStatements({ snapshotBucketArn })) {
          frontDoorFunction.addToRolePolicy(statement);
        }
        frontDoorFunction.addEnvironment("CHATTICUS_SNAPSHOT_BUCKET", computerOwnerStart.snapshotBucketName);
      }
    }

    if (Object.keys(ownerBrokerFaultVariables).length > 0 && this.ownerCredentialBrokerFunction === undefined) {
      throw new Error("The broker fault switch is set but the owner credential broker is not wired in this stack.");
    }

    const modelKeyProbeFunction = nodeFunction(
      "ModelKeyProbe",
      "model-key-probe.ts",
      256,
      30,
      "Every fifteen minutes lists models with the credential in use (the stored model key or a federated token), so a dead key raises an alarm without any traffic.",
      { ...sharedEnvironment, ...openAiEnvironment },
    );
    grantOpenAiKeyRead(modelKeyProbeFunction);
    new ssm.StringParameter(this, "OpenAiFederationRoleArns", {
      parameterName: openAiFederationSubjectsParameterName(environmentName),
      stringValue: openAiFederationRoleArns.join(","),
      description: "The IAM roles that exchange their AWS identity for an OpenAI token; the OpenAI provisioning script maps each one to this environment's service account.",
    });
    new events.Rule(this, "ModelKeyProbeSchedule", {
      schedule: events.Schedule.rate(cdk.Duration.minutes(MODEL_KEY_PROBE_INTERVAL_MINUTES)),
      targets: [new eventsTargets.LambdaFunction(modelKeyProbeFunction)],
    });

    const alarmTopic = new ChatticusAlarmTopic(this, "AlarmNotifications", {
      environmentName,
      notificationEmail: readAlarmNotificationEmail(this),
    }).topic;
    this.alarmTopic = alarmTopic;
    this.addAlarms(environmentName, alarmTopic, messagingTable, conversationsTable, [
      ["FrontDoor", "frontdoor", frontDoorFunction],
      ["TurnExecutor", "turnexecutor", turnExecutorFunction],
      ["TurnProbe", "turnprobe", turnProbeFunction],
      ["ComputerStarter", "computerstarter", computerStarterFunction],
      ["MessageErasure", "messageerasure", messageErasureFunction],
      ["ModelKeyProbe", "modelkeyprobe", modelKeyProbeFunction],
      ...(this.ownerCredentialBrokerFunction
        ? ([["OwnerCredentialBroker", "ownercredentialbroker", this.ownerCredentialBrokerFunction]] as const)
        : []),
    ]);

    new cdk.CfnOutput(this, "ControlPlaneFunctionUrl", {
      value: this.frontDoorFunctionUrl.url,
    });
    new cdk.CfnOutput(this, "ConversationsTableName", {
      value: conversationsTable.tableName,
    });
    new cdk.CfnOutput(this, "PiSessionsBucketName", {
      value: piSessionsBucket.bucketName,
    });
  }

  private addAlarms(
    environmentName: ChatticusCloudEnvironment,
    topic: sns.ITopic,
    messagingTable: dynamodb.ITable,
    conversationsTable: dynamodb.ITable,
    functions: ReadonlyArray<readonly [string, string, lambdaNodejs.NodejsFunction]>,
  ): void {
    const sum = { period: ALARM_PERIOD, statistic: "Sum" };
    const maximum = { period: ALARM_PERIOD, statistic: "Maximum" };

    for (const [functionId, suffix, target] of functions) {
      createChatticusAlarm(this, `${functionId}ErrorsAlarm`, {
        environmentName,
        nameSuffix: `${suffix}-errors`,
        metric: target.metricErrors(sum),
        threshold: 0,
        comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_THRESHOLD,
        summary: `The ${functionId} Lambda of the ${environmentName} control plane raised errors in the last five minutes.`,
        lookAt: `the CloudWatch log group of the ${functionId} function for stack traces, and the Errors graph of the function.`,
        topic,
      });
    }

    const frontDoorFunction = functions[0][2];
    createChatticusAlarm(this, "FrontDoor5xxAlarm", {
      environmentName,
      nameSuffix: "frontdoor-5xx",
      metric: new cloudwatch.Metric({
        namespace: "AWS/Lambda",
        metricName: "Url5xxCount",
        dimensionsMap: { FunctionName: frontDoorFunction.functionName },
        ...sum,
      }),
      threshold: FRONT_DOOR_5XX_THRESHOLD,
      comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
      summary: `The ${environmentName} front door answered users with server errors (HTTP 5xx).`,
      lookAt: "the FrontDoor function logs for the failing request, and whether OpenAI or DynamoDB is degraded.",
      topic,
    });

    this.addTurnOutcomeAlarms(environmentName, topic);
    this.addModelKeyProbeAlarm(environmentName, topic);

    const throttleMetrics: Record<string, cloudwatch.IMetric> = {};
    functions.forEach(([, , target], position) => {
      throttleMetrics[`throttles${position}`] = target.metricThrottles(sum);
    });
    createChatticusAlarm(this, "LambdaThrottlesAlarm", {
      environmentName,
      nameSuffix: "lambda-throttles",
      metric: new cloudwatch.MathExpression({
        expression: Object.keys(throttleMetrics).join(" + "),
        usingMetrics: throttleMetrics,
        period: ALARM_PERIOD,
        label: "Control plane Lambda throttles",
      }),
      threshold: 0,
      comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_THRESHOLD,
      summary: `A ${environmentName} control plane Lambda was throttled in the last five minutes.`,
      lookAt: "the Throttles graph per function, and the account concurrency limit in Service Quotas.",
      topic,
    });

    const queues: ReadonlyArray<readonly [string, string, sqs.Queue]> = [
      ["TurnRuns", "turnruns", this.turnRunsQueue],
      ["TurnProbes", "turnprobes", this.turnProbesQueue],
      ["ComputerStartJobs", "computerstartjobs", this.computerStartJobsQueue],
      ["MessageErasureJobs", "messageerasurejobs", this.messageErasureQueue],
    ];
    for (const [queueId, suffix, queue] of queues) {
      const deadLetterQueue = queue.deadLetterQueue?.queue;
      if (deadLetterQueue === undefined) {
        throw new Error(`The ${queueId} queue has no dead-letter queue to alarm on.`);
      }
      createChatticusAlarm(this, `${queueId}DeadLetterAlarm`, {
        environmentName,
        nameSuffix: `${suffix}-dead-letter`,
        metric: deadLetterQueue.metricApproximateNumberOfMessagesVisible(maximum),
        threshold: 1,
        comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
        summary: `A ${queueId} job in ${environmentName} failed five times and landed in its dead-letter queue.`,
        lookAt: `the ${queueId} dead-letter queue messages in SQS, and the consumer Lambda logs for the failure; redrive after fixing.`,
        topic,
      });
    }

    createChatticusAlarm(this, "TurnRunsOldestMessageAlarm", {
      environmentName,
      nameSuffix: "turnruns-oldest-message-age",
      metric: this.turnRunsQueue.metricApproximateAgeOfOldestMessage(maximum),
      threshold: TURN_QUEUE_OLDEST_MESSAGE_SECONDS,
      comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_THRESHOLD,
      summary: `A ${environmentName} turn job has waited more than fifteen minutes; turns are backing up.`,
      lookAt: "the TurnExecutor function concurrency and errors, and the TurnRuns queue depth in SQS.",
      topic,
    });

    const tables: ReadonlyArray<readonly [string, string, dynamodb.ITable]> = [
      ["Conversations", "conversations", conversationsTable],
      ["Messaging", "messaging", messagingTable],
    ];
    for (const [tableId, suffix, table] of tables) {
      createChatticusAlarm(this, `${tableId}TableThrottlesAlarm`, {
        environmentName,
        nameSuffix: `${suffix}-table-throttles`,
        metric: new cloudwatch.MathExpression({
          expression: "reads + writes",
          usingMetrics: {
            reads: table.metric("ReadThrottleEvents", sum),
            writes: table.metric("WriteThrottleEvents", sum),
          },
          period: ALARM_PERIOD,
          label: `${tableId} table throttled requests`,
        }),
        threshold: 0,
        comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_THRESHOLD,
        summary: `The ${environmentName} ${tableId} DynamoDB table throttled requests in the last five minutes.`,
        lookAt: `the ${tableId} table metrics for throttled reads and writes, and for a hot partition key.`,
        topic,
      });
    }
  }

  private addTurnOutcomeAlarms(environmentName: ChatticusCloudEnvironment, topic: sns.ITopic): void {
    const namespace = `Chatticus/${environmentName}`;
    const sum = { period: ALARM_PERIOD, statistic: "Sum" };
    const failureShareWindow = { period: TURN_FAILURE_SHARE_WINDOW, statistic: "Sum" };
    const turnsFailed = new cloudwatch.Metric({ namespace, metricName: "TurnsFailed", ...failureShareWindow });
    const turnsCompleted = new cloudwatch.Metric({ namespace, metricName: "TurnsCompleted", ...failureShareWindow });

    createChatticusAlarm(this, "TurnsFailedShareAlarm", {
      environmentName,
      nameSuffix: "turns-failed-share",
      metric: new cloudwatch.MathExpression({
        expression: `IF(FILL(failed, 0) >= ${TURN_FAILURE_SHARE_MINIMUM_FAILED_TURNS}, FILL(failed, 0) / (FILL(failed, 0) + FILL(completed, 0)), 0)`,
        usingMetrics: { failed: turnsFailed, completed: turnsCompleted },
        period: TURN_FAILURE_SHARE_WINDOW,
        label: "Share of finished turns that failed",
      }),
      threshold: TURN_FAILURE_SHARE_THRESHOLD,
      comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_THRESHOLD,
      summary: `More than half of the turns that finished in ${environmentName} in the last fifteen minutes failed, and at least ${TURN_FAILURE_SHARE_MINIMUM_FAILED_TURNS} did.`,
      lookAt: `the TurnsFailed metric by FailureClass in the ${namespace} namespace, then the TurnExecutor logs for provider_failed lines.`,
      topic,
    });

    createChatticusAlarm(this, "ProviderAuthenticationFailuresAlarm", {
      environmentName,
      nameSuffix: "provider-authentication-failures",
      metric: new cloudwatch.Metric({
        namespace,
        metricName: "TurnsFailed",
        dimensionsMap: { FailureClass: "provider_authentication" },
        ...sum,
      }),
      threshold: 1,
      comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
      summary: `A ${environmentName} turn failed because the model provider rejected the API key.`,
      lookAt: `the stored model key at the SSM parameter for ${environmentName}: replace it, then run the model key probe and confirm ModelKeyProbeSucceeded returns to 1.`,
      topic,
    });

    createChatticusAlarm(this, "OperatorPolicyUnavailableAlarm", {
      environmentName,
      nameSuffix: "operator-policy-unavailable",
      metric: new cloudwatch.Metric({ namespace, metricName: "OperatorPolicyUnavailable", ...sum }),
      threshold: OPERATOR_POLICY_UNAVAILABLE_THRESHOLD,
      comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
      summary: `The ${environmentName} operator or access policy could not decide ${OPERATOR_POLICY_UNAVAILABLE_THRESHOLD} or more times in five minutes, so tool calls are being blocked.`,
      lookAt: "the operator_policy_error and access_policy_error log lines in the TurnExecutor and FrontDoor logs, and the Dogwood module and policy history table health.",
      topic,
    });
  }

  private addModelKeyProbeAlarm(environmentName: ChatticusCloudEnvironment, topic: sns.ITopic): void {
    const alarm = new cloudwatch.Alarm(this, "ModelKeyProbeFailingAlarm", {
      alarmName: `chatticus-${environmentName}-model-key-probe-failing`,
      alarmDescription: `The ${environmentName} model key probe reported a failure for two checks in a row, or stopped reporting. Look at: the ModelKeyProbe logs for the HTTP status and error code, then the stored model key.`,
      metric: new cloudwatch.Metric({
        namespace: `Chatticus/${environmentName}`,
        metricName: "ModelKeyProbeSucceeded",
        period: cdk.Duration.minutes(MODEL_KEY_PROBE_INTERVAL_MINUTES),
        statistic: "Minimum",
      }),
      threshold: 1,
      comparisonOperator: cloudwatch.ComparisonOperator.LESS_THAN_THRESHOLD,
      evaluationPeriods: 2,
      treatMissingData: cloudwatch.TreatMissingData.BREACHING,
    });
    alarm.addAlarmAction(new cloudwatchActions.SnsAction(topic));
  }
}
