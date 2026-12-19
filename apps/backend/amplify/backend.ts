import { defineBackend } from '@aws-amplify/backend'
import { Duration, Stack } from 'aws-cdk-lib'
import { Alarm, ComparisonOperator, Metric, TreatMissingData } from 'aws-cdk-lib/aws-cloudwatch'
import { AttributeType, BillingMode, Table } from 'aws-cdk-lib/aws-dynamodb'
import { Rule, RuleTargetInput, Schedule } from 'aws-cdk-lib/aws-events'
import { LambdaFunction } from 'aws-cdk-lib/aws-events-targets'
import { PolicyStatement } from 'aws-cdk-lib/aws-iam'
import { auth } from './auth/resource'
import { data, dispatch } from './data/resource'
import { storage } from './storage/resource'

const backend = defineBackend({ auth, data, dispatch, storage })

const lambda = backend.dispatch.resources.lambda
const table = new Table(Stack.of(lambda), 'RunLedger', {
  partitionKey: { name: 'pk', type: AttributeType.STRING },
  billingMode: BillingMode.PAY_PER_REQUEST,
  pointInTimeRecoverySpecification: { pointInTimeRecoveryEnabled: true },
  timeToLiveAttribute: 'expiresAt',
})
table.addGlobalSecondaryIndex({
  indexName: 'gsi1',
  partitionKey: { name: 'gsi1pk', type: AttributeType.STRING },
  sortKey: { name: 'gsi1sk', type: AttributeType.STRING },
})
lambda.addToRolePolicy(new PolicyStatement({
  actions: ['dynamodb:GetItem', 'dynamodb:PutItem', 'dynamodb:Query'],
  resources: [table.tableArn, `${table.tableArn}/index/*`],
}))
backend.dispatch.addEnvironment('RUN_TABLE', table.tableName)

new Rule(Stack.of(lambda), 'RaahatExpirySweepRule', {
  schedule: Schedule.rate(Duration.minutes(15)),
  targets: [
    new LambdaFunction(lambda, {
      event: RuleTargetInput.fromObject({
        source: 'aws.events',
        fieldName: 'runExpirySweep',
      }),
    }),
  ],
})

const stack = Stack.of(lambda)

new Alarm(stack, 'RaahatLambdaErrorsAlarm', {
  alarmDescription: 'Triggers when Raahat dispatch Lambda emits unhandled errors.',
  metric: lambda.metricErrors({ period: Duration.minutes(5), statistic: 'Sum' }),
  threshold: 1,
  evaluationPeriods: 1,
  comparisonOperator: ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
  treatMissingData: TreatMissingData.NOT_BREACHING,
})

new Alarm(stack, 'RaahatLambdaThrottlesAlarm', {
  alarmDescription: 'Triggers when DynamoDB/Lambda burst capacity throttles invocations.',
  metric: lambda.metricThrottles({ period: Duration.minutes(5), statistic: 'Sum' }),
  threshold: 1,
  evaluationPeriods: 1,
  comparisonOperator: ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
  treatMissingData: TreatMissingData.NOT_BREACHING,
})

new Alarm(stack, 'RaahatLambdaLatencyAlarm', {
  alarmDescription: 'Triggers when p95 Lambda duration exceeds 5 seconds.',
  metric: lambda.metricDuration({ period: Duration.minutes(5), statistic: 'p95' }),
  threshold: 5000,
  evaluationPeriods: 2,
  comparisonOperator: ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
  treatMissingData: TreatMissingData.NOT_BREACHING,
})

new Alarm(stack, 'RaahatTransactionConflictSpikeAlarm', {
  alarmDescription: 'Triggers on repeated optimistic-lock/transaction conflicts (5+ in 5m).',
  metric: new Metric({
    namespace: 'Raahat/Reliability',
    metricName: 'TransactionConflict',
    period: Duration.minutes(5),
    statistic: 'Sum',
  }),
  threshold: 5,
  evaluationPeriods: 1,
  comparisonOperator: ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
  treatMissingData: TreatMissingData.NOT_BREACHING,
})

new Alarm(stack, 'RaahatExpirySweepFailureAlarm', {
  alarmDescription: 'Triggers if the EventBridge 15-minute expiry sweep fails.',
  metric: new Metric({
    namespace: 'Raahat/Reliability',
    metricName: 'ExpirySweepFailure',
    period: Duration.minutes(15),
    statistic: 'Sum',
  }),
  threshold: 1,
  evaluationPeriods: 1,
  comparisonOperator: ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
  treatMissingData: TreatMissingData.NOT_BREACHING,
})
