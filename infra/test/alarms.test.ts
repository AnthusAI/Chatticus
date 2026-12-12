import assert from "node:assert/strict";
import * as cdk from "aws-cdk-lib";
import { Match, Template } from "aws-cdk-lib/assertions";
import { describe, it } from "node:test";
import { ControlPlaneStack } from "../lib/control-plane-stack";
import {
  CHATTICUS_CLOUD_ENVIRONMENTS,
  ChatticusCloudEnvironment,
  openAiApiKeyParameterName,
  THIN_TURN_STACK_IDS,
} from "../lib/environments";
import { ThinTurnStack } from "../lib/thin-turn-stack";

const ENV = { account: "111111111111", region: "us-east-1" };
const EMAIL_PATTERN = /[A-Za-z0-9._+-]+@[A-Za-z0-9-]+\.[A-Za-z0-9.-]+/;
const CONTEXT_EMAIL = "owner-alerts@example.test";

function synthControlPlane(
  environmentName: ChatticusCloudEnvironment,
  context: Record<string, string> = {},
): Template {
  const app = new cdk.App({ context: { computerHostStart: "noop", ...context } });
  const thinTurn = new ThinTurnStack(app, THIN_TURN_STACK_IDS[environmentName], {
    env: ENV,
    chatticusEnvironment: environmentName,
  });
  const stack = new ControlPlaneStack(app, "ControlPlane", {
    env: ENV,
    chatticusEnvironment: environmentName,
    messagingTable: thinTurn.messagingTable,
  });
  return Template.fromStack(stack);
}

function alarmsOf(template: Template): Record<string, Record<string, any>> {
  const resources = template.findResources("AWS::CloudWatch::Alarm");
  const byName: Record<string, Record<string, any>> = {};
  for (const resource of Object.values(resources)) {
    byName[resource.Properties.AlarmName] = resource.Properties;
  }
  return byName;
}

const OPENAI_PARAMETER_NAME = Object.fromEntries(
  CHATTICUS_CLOUD_ENVIRONMENTS.map((name) => [name, openAiApiKeyParameterName(name)]),
);

const CONTROL_PLANE_ALARM_SUFFIXES = [
  "frontdoor-errors",
  "turnexecutor-errors",
  "turnprobe-errors",
  "computerstarter-errors",
  "frontdoor-5xx",
  "lambda-throttles",
  "turnruns-dead-letter",
  "turnprobes-dead-letter",
  "computerstartjobs-dead-letter",
  "turnruns-oldest-message-age",
  "conversations-table-throttles",
  "messaging-table-throttles",
  "modelkeyprobe-errors",
  "turns-failed-share",
  "provider-authentication-failures",
  "operator-policy-unavailable",
  "model-key-probe-failing",
];

const ALARMS_THAT_TREAT_MISSING_DATA_AS_BREACHING = ["model-key-probe-failing"];

describe("production alarms", () => {
  for (const environmentName of CHATTICUS_CLOUD_ENVIRONMENTS) {
    describe(environmentName, () => {
      const controlPlane = synthControlPlane(environmentName);
      const alarms = alarmsOf(controlPlane);

      it("names every control plane alarm with the environment prefix", () => {
        for (const suffix of CONTROL_PLANE_ALARM_SUFFIXES) {
          assert.ok(
            alarms[`chatticus-${environmentName}-${suffix}`],
            `alarm chatticus-${environmentName}-${suffix} exists`,
          );
        }
        for (const name of Object.keys(alarms)) {
          assert.ok(name.startsWith(`chatticus-${environmentName}-`), `${name} is prefixed`);
        }
      });

      it("wires every control plane alarm to the notification topic and nothing else", () => {
        for (const [name, alarm] of Object.entries(alarms)) {
          assert.equal(alarm.AlarmActions.length, 1, `${name} has one alarm action`);
          assert.ok(alarm.AlarmActions[0].Ref, `${name} targets the topic of its own stack`);
          const silenceIsAFailure = ALARMS_THAT_TREAT_MISSING_DATA_AS_BREACHING.some((suffix) => name.endsWith(suffix));
          assert.equal(
            alarm.TreatMissingData,
            silenceIsAFailure ? "breaching" : "notBreaching",
            `${name} treats missing data as ${silenceIsAFailure ? "a failure" : "healthy"}`,
          );
          assert.ok(
            String(alarm.AlarmDescription).includes("Look at"),
            `${name} says what to look at`,
          );
        }
      });

      it("alarms on any Lambda error over five minutes", () => {
        controlPlane.hasResourceProperties("AWS::CloudWatch::Alarm", {
          AlarmName: `chatticus-${environmentName}-frontdoor-errors`,
          Namespace: "AWS/Lambda",
          MetricName: "Errors",
          Statistic: "Sum",
          Period: 300,
          Threshold: 0,
          ComparisonOperator: "GreaterThanThreshold",
        });
      });

      it("alarms on a dead-letter queue holding any message", () => {
        controlPlane.hasResourceProperties("AWS::CloudWatch::Alarm", {
          AlarmName: `chatticus-${environmentName}-turnruns-dead-letter`,
          Namespace: "AWS/SQS",
          MetricName: "ApproximateNumberOfMessagesVisible",
          Threshold: 1,
          ComparisonOperator: "GreaterThanOrEqualToThreshold",
        });
      });

      it("alarms when the oldest turn job is older than fifteen minutes", () => {
        controlPlane.hasResourceProperties("AWS::CloudWatch::Alarm", {
          AlarmName: `chatticus-${environmentName}-turnruns-oldest-message-age`,
          MetricName: "ApproximateAgeOfOldestMessage",
          Threshold: 900,
        });
      });

      it("alarms on provider authentication failures within five minutes", () => {
        controlPlane.hasResourceProperties("AWS::CloudWatch::Alarm", {
          AlarmName: `chatticus-${environmentName}-provider-authentication-failures`,
          Namespace: `Chatticus/${environmentName}`,
          MetricName: "TurnsFailed",
          Dimensions: [{ Name: "FailureClass", Value: "provider_authentication" }],
          Period: 300,
          Threshold: 1,
          ComparisonOperator: "GreaterThanOrEqualToThreshold",
        });
      });

      it("alarms when more than half of finished turns fail and at least three did", () => {
        const alarm = alarms[`chatticus-${environmentName}-turns-failed-share`]!;
        assert.equal(alarm.Threshold, 0.5);
        const expression = alarm.Metrics.find((metric: any) => metric.Expression)?.Expression as string;
        assert.match(expression, />= 3/);
        const sources = alarm.Metrics.filter((metric: any) => metric.MetricStat).map((metric: any) => metric.MetricStat);
        assert.deepEqual(sources.map((source: any) => source.Metric.MetricName).sort(), ["TurnsCompleted", "TurnsFailed"]);
        assert.ok(sources.every((source: any) => source.Period === 900 && source.Metric.Namespace === `Chatticus/${environmentName}`));
      });

      it("alarms when the operator policy could not decide five times in five minutes", () => {
        controlPlane.hasResourceProperties("AWS::CloudWatch::Alarm", {
          AlarmName: `chatticus-${environmentName}-operator-policy-unavailable`,
          MetricName: "OperatorPolicyUnavailable",
          Period: 300,
          Threshold: 5,
        });
      });

      it("alarms when the model key probe fails twice in a row or stops reporting", () => {
        controlPlane.hasResourceProperties("AWS::CloudWatch::Alarm", {
          AlarmName: `chatticus-${environmentName}-model-key-probe-failing`,
          MetricName: "ModelKeyProbeSucceeded",
          Statistic: "Minimum",
          Period: 900,
          EvaluationPeriods: 2,
          Threshold: 1,
          ComparisonOperator: "LessThanThreshold",
          TreatMissingData: "breaching",
        });
      });

      it("runs the model key probe every fifteen minutes with read access to its one parameter", () => {
        controlPlane.hasResourceProperties("AWS::Events::Rule", { ScheduleExpression: "rate(15 minutes)" });
        const probe = Object.values(controlPlane.findResources("AWS::Lambda::Function")).find((resource: any) =>
          String(resource.Properties.Description ?? "").includes("stored model key"),
        )!;
        assert.equal(probe.Properties.Environment.Variables.OPENAI_API_KEY_PARAMETER, OPENAI_PARAMETER_NAME[environmentName]);
      });

      it("covers the FrontDoor function URL 5xx metric", () => {
        controlPlane.hasResourceProperties("AWS::CloudWatch::Alarm", {
          AlarmName: `chatticus-${environmentName}-frontdoor-5xx`,
          Namespace: "AWS/Lambda",
          MetricName: "Url5xxCount",
        });
      });

      it("lets CloudWatch publish to the topic of its own account", () => {
        controlPlane.hasResourceProperties("AWS::SNS::TopicPolicy", {
          PolicyDocument: {
            Statement: Match.arrayWith([
              Match.objectLike({
                Action: "sns:Publish",
                Principal: { Service: "cloudwatch.amazonaws.com" },
              }),
            ]),
          },
        });
      });
    });
  }

  describe("with the owner on the notification topic", () => {
    it("subscribes the email from the budgets notification context only", () => {
      const template = synthControlPlane("production", {
        budgetsNotificationEmail: CONTEXT_EMAIL,
      });
      template.hasResourceProperties("AWS::SNS::Subscription", {
        Protocol: "email",
        Endpoint: CONTEXT_EMAIL,
        TopicArn: Match.anyValue(),
      });
    });

    it("synthesizes no email address and no subscription without the context", () => {
      const template = synthControlPlane("production");
      template.resourceCountIs("AWS::SNS::Subscription", 0);
      assert.doesNotMatch(JSON.stringify(template.toJSON()), EMAIL_PATTERN);
    });
  });
});
