import * as cdk from "aws-cdk-lib";
import * as iam from "aws-cdk-lib/aws-iam";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as lambdaNodejs from "aws-cdk-lib/aws-lambda-nodejs";
import * as customResources from "aws-cdk-lib/custom-resources";
import * as path from "path";
import { Construct } from "constructs";
import { CHATTICUS_LOG_RETENTION } from "./log-retention";

export const OUTBOUND_FEDERATION_RESOURCE_TYPE = "Custom::OutboundWebIdentityFederation";

export interface OutboundWebIdentityFederationProps {
  /** The SSM String parameter that receives the account's issuer URL. */
  readonly issuerParameterName: string;
}

/**
 * Switches on outbound web identity federation for the AWS account, which lets IAM roles call `sts:GetWebIdentityToken`,
 * and records the account's issuer URL in SSM. The setting is account wide and every environment of an account declares
 * this resource: enabling is idempotent, the resource is retained, and deleting it never switches the setting off, so no
 * environment owns it and none can break another by being removed.
 */
export class OutboundWebIdentityFederation extends Construct {
  readonly issuerParameterArn: string;

  constructor(scope: Construct, id: string, props: OutboundWebIdentityFederationProps) {
    super(scope, id);
    this.issuerParameterArn = cdk.Stack.of(this).formatArn({
      service: "ssm",
      resource: "parameter",
      resourceName: props.issuerParameterName.replace(/^\//, ""),
    });

    const handler = new lambdaNodejs.NodejsFunction(this, "Handler", {
      entry: path.join(__dirname, "../../conversation/src/lambdas/outbound-web-identity-federation.ts"),
      handler: "handler",
      runtime: lambda.Runtime.NODEJS_22_X,
      architecture: lambda.Architecture.ARM_64,
      memorySize: 128,
      timeout: cdk.Duration.seconds(30),
      logRetention: CHATTICUS_LOG_RETENTION,
      description: "Makes sure outbound web identity federation is enabled for the account and records its issuer URL.",
      bundling: { target: "node22", sourceMap: true, externalModules: [] },
    });
    handler.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ["iam:EnableOutboundWebIdentityFederation", "iam:GetOutboundWebIdentityFederationInfo"],
        resources: ["*"],
      }),
    );
    handler.addToRolePolicy(new iam.PolicyStatement({ actions: ["ssm:PutParameter"], resources: [this.issuerParameterArn] }));

    const provider = new customResources.Provider(this, "Provider", {
      onEventHandler: handler,
      logRetention: CHATTICUS_LOG_RETENTION,
    });
    const resource = new cdk.CustomResource(this, "Resource", {
      serviceToken: provider.serviceToken,
      resourceType: OUTBOUND_FEDERATION_RESOURCE_TYPE,
      properties: { IssuerParameterName: props.issuerParameterName },
      removalPolicy: cdk.RemovalPolicy.RETAIN,
    });
    resource.node.addDependency(handler);
  }
}
