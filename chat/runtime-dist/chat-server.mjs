// conversation/src/http/embedded-chat-app.ts
import { Hono } from "hono";

// conversation/src/auth/cognito.ts
import { CognitoJwtVerifier } from "aws-jwt-verify";
var CognitoTokenError = class extends Error {
  constructor(message) {
    super(message);
    this.name = "CognitoTokenError";
  }
};

// conversation/src/auth/principal.ts
var IdentityNotFoundError = class extends Error {
  constructor(message) {
    super(message);
    this.name = "IdentityNotFoundError";
  }
};
var MembershipNotFoundError = class extends Error {
  userId;
  constructor(message, userId = null) {
    super(message);
    this.name = "MembershipNotFoundError";
    this.userId = userId;
  }
};
var OrgAccessDeniedError = class extends Error {
  constructor(message) {
    super(message);
    this.name = "OrgAccessDeniedError";
  }
};
var NotAMemberError = class extends OrgAccessDeniedError {
  userId;
  constructor(message, userId) {
    super(message);
    this.name = "NotAMemberError";
    this.userId = userId;
  }
};
var PrincipalAudienceDeniedError = class extends Error {
  constructor(message) {
    super(message);
    this.name = "PrincipalAudienceDeniedError";
  }
};
var PrincipalHttpError = class extends Error {
  status;
  detail;
  /** The user id of a signed-in caller who is not a member of the organization in the path; null for every other refusal. */
  nonMemberUserId;
  constructor(status, detail, nonMemberUserId = null) {
    super(detail);
    this.status = status;
    this.detail = detail;
    this.nonMemberUserId = nonMemberUserId;
    this.name = "PrincipalHttpError";
  }
};
var orgPathPattern = /^\/orgs\/([^/]+)(?:\/|$)/;
function parseBearerToken(authorization) {
  if (authorization === null) {
    return null;
  }
  const separatorIndex = authorization.indexOf(" ");
  const scheme = separatorIndex === -1 ? authorization : authorization.slice(0, separatorIndex);
  if (scheme.toLowerCase() !== "bearer") {
    return null;
  }
  const token = separatorIndex === -1 ? "" : authorization.slice(separatorIndex + 1).trim();
  return token === "" ? null : token;
}
function orgTenantIdFromPath(path) {
  const match = orgPathPattern.exec(path);
  return match === null ? null : match[1] ?? null;
}
async function resolveUserPrincipalFromToken(dependencies, tenantId, token) {
  const claims = await dependencies.verifier.verifyIdToken(token);
  const identity = await dependencies.directory.getIdentityByEmail(claims.email);
  if (identity === null) {
    throw new IdentityNotFoundError(`No identity is registered for email '${claims.email}'.`);
  }
  let cached = dependencies.membershipCache.get(tenantId, identity.userId);
  if (cached === void 0) {
    const membership = await dependencies.directory.getMembership(tenantId, identity.userId);
    if (membership === null) {
      throw new MembershipNotFoundError(
        `User '${identity.userId}' is not a member of organization '${tenantId}'.`,
        identity.userId
      );
    }
    const organizationStatus = await dependencies.directory.getOrganizationStatus(tenantId);
    cached = { membership, organizationStatus, role: membership.role };
    dependencies.membershipCache.set(tenantId, identity.userId, cached);
  }
  return {
    kind: "user",
    tenantId,
    userId: identity.userId,
    workerId: null,
    organizationStatus: cached.organizationStatus,
    role: cached.role
  };
}
async function verifyOrgAccess(principal, pathTenantId, dependencies) {
  if (principal.kind === "worker") {
    if (principal.tenantId !== pathTenantId) {
      throw new OrgAccessDeniedError(
        `Worker '${principal.workerId}' is not registered for organization '${pathTenantId}'.`
      );
    }
    return;
  }
  if (principal.userId === null) {
    throw new OrgAccessDeniedError("User principal is missing user_id.");
  }
  const membership = await dependencies.directory.getMembership(pathTenantId, principal.userId);
  if (membership === null) {
    throw new NotAMemberError(
      `User '${principal.userId}' is not a member of organization '${pathTenantId}'.`,
      principal.userId
    );
  }
  const status = await dependencies.directory.getOrganizationStatus(pathTenantId);
  if (dependencies.requireEnabledMember && status !== "enabled") {
    throw new OrgAccessDeniedError(
      `Organization '${pathTenantId}' has status '${status}'; enabled membership is required.`
    );
  }
}
function forbidden(detail) {
  return new PrincipalHttpError(403, detail);
}
async function resolvePrincipal(request, dependencies) {
  const tenantId = orgTenantIdFromPath(new URL(request.url).pathname);
  if (tenantId === null) {
    throw forbidden("user credential required");
  }
  const token = parseBearerToken(request.headers.get("Authorization"));
  if (token === null) {
    throw forbidden("user credential required");
  }
  if (await dependencies.directory.verifyWorkerToken(tenantId, token) !== null) {
    throw forbidden("worker credential not accepted on this route");
  }
  let principal = null;
  if (dependencies.integrationTestAuthenticator !== void 0) {
    principal = await dependencies.integrationTestAuthenticator(tenantId, token);
  }
  try {
    if (principal === null) {
      principal = await resolveUserPrincipalFromToken(dependencies, tenantId, token);
    }
    await verifyOrgAccess(principal, tenantId, dependencies);
  } catch (error) {
    if (error instanceof CognitoTokenError || error instanceof IdentityNotFoundError || error instanceof MembershipNotFoundError || error instanceof OrgAccessDeniedError || error instanceof PrincipalAudienceDeniedError) {
      if (error instanceof NotAMemberError || error instanceof MembershipNotFoundError) {
        throw new PrincipalHttpError(403, error.message, error.userId);
      }
      throw forbidden(error.message);
    }
    throw error;
  }
  return principal;
}

// conversation/src/http/errors.ts
var DomainError = class extends Error {
  code;
  constructor(code, message) {
    super(message);
    this.code = code;
    this.name = this.constructor.name;
  }
};
var WorkerRegistrationRefusedError = class extends DomainError {
  constructor(message) {
    super("worker_registration_refused", message);
  }
};
var WorkerNotRegisteredError = class extends DomainError {
  constructor(message) {
    super("worker_not_registered", message);
  }
};
var ChannelNotFoundError = class extends DomainError {
  constructor(message) {
    super("channel_not_found", message);
  }
};
var ChannelTenantMismatchError = class extends DomainError {
  constructor(message) {
    super("channel_tenant_mismatch", message);
  }
};
var InvalidChannelIdentityError = class extends DomainError {
  constructor(message) {
    super("invalid_channel_identity", message);
  }
};
var ActorNotInChannelError = class extends DomainError {
  constructor(message) {
    super("actor_not_in_channel", message);
  }
};
var MessageBodyTooLargeError = class extends DomainError {
  constructor(message) {
    super("message_body_too_large", message);
  }
};
var IdempotencyKeyReuseError = class extends DomainError {
  constructor(message) {
    super("idempotency_key_reused", message);
  }
};
var IdempotencyReservationBusyError = class extends DomainError {
  constructor(message) {
    super("idempotency_reservation_busy", message);
  }
};
var TurnNotFoundError = class extends DomainError {
  constructor(message) {
    super("turn_not_found", message);
  }
};
var TurnAccessDeniedError = class extends DomainError {
  constructor(message) {
    super("turn_access_denied", message);
  }
};
var StaleAttemptError = class extends DomainError {
  constructor(message) {
    super("stale_attempt", message);
  }
};
var TurnClaimDeniedError = class extends DomainError {
  constructor(message) {
    super("turn_claim_denied", message);
  }
};
var TurnReconcilingError = class extends DomainError {
  constructor(message) {
    super("turn_reconciling", message);
  }
};
var TurnTerminalError = class extends DomainError {
  constructor(message) {
    super("turn_terminal", message);
  }
};
var TurnNotWaitingError = class extends DomainError {
  constructor(message) {
    super("turn_not_waiting", message);
  }
};
var ComputerNotReadyError = class extends DomainError {
  constructor(message) {
    super("computer_not_ready", message);
  }
};
var TaskNotFoundError = class extends DomainError {
  constructor(message) {
    super("task_not_found", message);
  }
};
var TaskAccessDeniedError = class extends DomainError {
  constructor(message) {
    super("task_access_denied", message);
  }
};
var MemberStandingRequiredError = class extends DomainError {
  constructor(message) {
    super("member_standing_required", message);
  }
};
var GrantExceedsMemberStandingError = class extends DomainError {
  constructor(message) {
    super("grant_exceeds_member_standing", message);
  }
};
var OrganizationNotFoundError = class extends DomainError {
  constructor(message) {
    super("organization_not_found", message);
  }
};
var OrganizationStatusTransitionError = class extends DomainError {
  constructor(message) {
    super("organization_status_transition", message);
  }
};
var NotOrganizationOwnerError = class extends DomainError {
  constructor(message) {
    super("not_organization_owner", message);
  }
};
var OrganizationOwnerCapError = class extends DomainError {
  constructor(message) {
    super("organization_owner_cap", message);
  }
};
var OrganizationCreationRateLimitedError = class extends DomainError {
  constructor(message) {
    super("organization_creation_rate_limited", message);
  }
};
var OrganizationNameTooLongError = class extends DomainError {
  constructor(message) {
    super("organization_name_too_long", message);
  }
};
var WaitlistRateLimitedError = class extends DomainError {
  constructor(message) {
    super("waitlist_rate_limited", message);
  }
};
var ComputerActionNotFoundError = class extends DomainError {
  constructor(message) {
    super("computer_action_not_found", message);
  }
};
var ComputerActionNotClaimedError = class extends DomainError {
  constructor(message) {
    super("computer_action_not_claimed", message);
  }
};
var ComputerNotFoundError = class extends DomainError {
  constructor(message) {
    super("computer_not_found", message);
  }
};
var CapabilitySinkDenied = class extends DomainError {
  constructor(message) {
    super("capability_sink_denied", message);
  }
};
function statusFor(error) {
  if (error instanceof CapabilitySinkDenied) {
    return 403;
  }
  if (error instanceof ChannelTenantMismatchError || error instanceof TurnAccessDeniedError || error instanceof ActorNotInChannelError) {
    return 403;
  }
  if (error instanceof TaskAccessDeniedError) {
    return 403;
  }
  if (error instanceof WorkerRegistrationRefusedError) {
    return 403;
  }
  if (error instanceof MemberStandingRequiredError || error instanceof GrantExceedsMemberStandingError) {
    return 403;
  }
  if (error instanceof TaskNotFoundError || error instanceof WorkerNotRegisteredError || error instanceof ComputerActionNotFoundError || error instanceof ComputerNotFoundError) {
    return 404;
  }
  if (error instanceof ComputerActionNotClaimedError) {
    return 409;
  }
  if (error instanceof IdempotencyKeyReuseError) {
    return 409;
  }
  if (error instanceof MessageBodyTooLargeError) {
    return 413;
  }
  if (error instanceof IdempotencyReservationBusyError) {
    return 409;
  }
  if (error instanceof StaleAttemptError || error instanceof TurnClaimDeniedError) {
    return 409;
  }
  if (error instanceof TurnReconcilingError || error instanceof TurnTerminalError || error instanceof TurnNotWaitingError || error instanceof ComputerNotReadyError) {
    return 409;
  }
  if (error instanceof ChannelNotFoundError || error instanceof TurnNotFoundError) {
    return 404;
  }
  if (error instanceof OrganizationNotFoundError) {
    return 404;
  }
  if (error instanceof OrganizationOwnerCapError) {
    return 409;
  }
  if (error instanceof OrganizationStatusTransitionError) {
    return 409;
  }
  if (error instanceof OrganizationCreationRateLimitedError) {
    return 429;
  }
  if (error instanceof WaitlistRateLimitedError) {
    return 429;
  }
  if (error instanceof OrganizationNameTooLongError) {
    return 400;
  }
  if (error instanceof NotOrganizationOwnerError) {
    return 403;
  }
  return 400;
}

// conversation/src/domain/channels.ts
import { createHash } from "node:crypto";

// conversation/src/budget/decimal.ts
var TEN = 10n;
var DECIMAL_PATTERN = /^([+-])?(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/;
function powerOfTen(exponent) {
  return TEN ** BigInt(exponent);
}
var Decimal = class _Decimal {
  units;
  scale;
  constructor(units, scale) {
    this.units = units;
    this.scale = scale;
  }
  static parse(text) {
    const match = DECIMAL_PATTERN.exec(text.trim());
    if (match === null) {
      throw new Error(`Not a decimal number: ${JSON.stringify(text)}`);
    }
    const [, sign, whole = "", fraction = "", exponentText] = match;
    const digits = `${whole}${fraction}`;
    if (digits.length === 0) {
      throw new Error(`Not a decimal number: ${JSON.stringify(text)}`);
    }
    let units = BigInt(digits);
    let scale = fraction.length - (exponentText === void 0 ? 0 : Number(exponentText));
    if (scale < 0) {
      units *= powerOfTen(-scale);
      scale = 0;
    }
    return new _Decimal(sign === "-" ? -units : units, scale);
  }
  static zero() {
    return new _Decimal(0n, 0);
  }
  add(other) {
    const scale = Math.max(this.scale, other.scale);
    return new _Decimal(this.alignedTo(scale) + other.alignedTo(scale), scale);
  }
  multiplyByInteger(factor) {
    return new _Decimal(this.units * BigInt(factor), this.scale);
  }
  divideByPowerOfTen(exponent) {
    return new _Decimal(this.units, this.scale + exponent);
  }
  /** Divide by a positive integer and round half to even at `scale` fraction digits. */
  divideByInteger(divisor, scale) {
    if (!Number.isInteger(divisor) || divisor <= 0) {
      throw new Error(`Cannot divide a decimal by ${divisor}.`);
    }
    const negative = this.units < 0n;
    const magnitude = negative ? -this.units : this.units;
    const numerator = scale >= this.scale ? magnitude * powerOfTen(scale - this.scale) : magnitude;
    const denominator = BigInt(divisor) * (scale >= this.scale ? 1n : powerOfTen(this.scale - scale));
    let quotient = numerator / denominator;
    const doubledRemainder = numerator % denominator * 2n;
    if (doubledRemainder > denominator || doubledRemainder === denominator && quotient % 2n === 1n) {
      quotient += 1n;
    }
    return new _Decimal(negative ? -quotient : quotient, scale);
  }
  /** Round half to even at `scale` fraction digits, like Python `quantize`. */
  quantize(scale) {
    if (scale >= this.scale) {
      return new _Decimal(this.alignedTo(scale), scale);
    }
    const divisor = powerOfTen(this.scale - scale);
    const negative = this.units < 0n;
    const magnitude = negative ? -this.units : this.units;
    let quotient = magnitude / divisor;
    const remainder = magnitude % divisor;
    const doubled = remainder * 2n;
    if (doubled > divisor || doubled === divisor && quotient % 2n === 1n) {
      quotient += 1n;
    }
    return new _Decimal(negative ? -quotient : quotient, scale);
  }
  compare(other) {
    const scale = Math.max(this.scale, other.scale);
    const left = this.alignedTo(scale);
    const right = other.alignedTo(scale);
    if (left === right) {
      return 0;
    }
    return left < right ? -1 : 1;
  }
  equals(other) {
    return this.compare(other) === 0;
  }
  isPositive() {
    return this.units > 0n;
  }
  toString() {
    const negative = this.units < 0n;
    const digits = (negative ? -this.units : this.units).toString().padStart(this.scale + 1, "0");
    const whole = digits.slice(0, digits.length - this.scale);
    const fraction = digits.slice(digits.length - this.scale);
    const body = this.scale === 0 ? whole : `${whole}.${fraction}`;
    return negative ? `-${body}` : body;
  }
  alignedTo(scale) {
    return this.units * powerOfTen(scale - this.scale);
  }
};

// conversation/src/budget/computer-runtime.ts
var COMPUTER_TASK_USD_PER_HOUR = Decimal.parse("0.009875");
var MOST_A_HOSTED_COMPUTER_COSTS_IN_ONE_DAY_USD = COMPUTER_TASK_USD_PER_HOUR.multiplyByInteger(24);

// conversation/src/domain/bots.ts
var BotNotFoundError = class extends Error {
  constructor(message) {
    super(message);
    this.name = "BotNotFoundError";
  }
};
function pythonRepr(value) {
  if (value.includes("'") && !value.includes('"')) {
    return `"${value}"`;
  }
  return `'${value.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;
}
async function botById(tenantId, botId, deps) {
  const bot = await deps.store.getBot(tenantId, botId);
  if (bot === null || bot.tenantId !== tenantId) {
    throw new BotNotFoundError(botId);
  }
  return bot;
}

// conversation/src/domain/channels.ts
var NAMESPACE_URL = "6ba7b811-9dad-11d1-80b4-00c04fd430c8";
function uuid5(namespace, name) {
  const hash = createHash("sha1").update(Buffer.from(namespace.replace(/-/g, ""), "hex")).update(Buffer.from(name, "utf8")).digest();
  const bytes = Buffer.from(hash.subarray(0, 16));
  bytes[6] = bytes[6] & 15 | 80;
  bytes[8] = bytes[8] & 63 | 128;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
function pythonJsonString(value) {
  return JSON.stringify(value).replace(/[\u007f-￿]/g, (character) => {
    return `\\u${character.charCodeAt(0).toString(16).padStart(4, "0")}`;
  });
}
function directChannelId(tenantId, userId, botId) {
  const identity = `[${[tenantId, userId, botId].map(pythonJsonString).join(", ")}]`;
  return uuid5(NAMESPACE_URL, `chatticus:direct:${identity}`);
}
async function createChannel(tenantId, userId, botIds, options, deps) {
  const kind = options.kind ?? "direct";
  const uniqueBotIds = [...new Set(botIds)];
  const normalizedName = options.name === void 0 || options.name === null ? null : options.name.trim();
  if (kind === "direct") {
    if (uniqueBotIds.length !== 1 || normalizedName !== null) {
      throw new InvalidChannelIdentityError("A direct channel requires exactly one bot and no name.");
    }
  } else if (kind === "named") {
    if (!normalizedName) {
      throw new InvalidChannelIdentityError("A named channel requires a name.");
    }
  } else {
    throw new InvalidChannelIdentityError(`Unknown channel kind ${pythonRepr(String(kind))}.`);
  }
  const idempotencyKey = options.idempotencyKey ?? null;
  if (idempotencyKey !== null) {
    const cached = await deps.store.getChannelIdempotency(tenantId, idempotencyKey);
    if (cached !== null) {
      return cached;
    }
  }
  const participants = [{ kind: "human", actorId: userId }];
  for (const botId of uniqueBotIds) {
    const bot = await botById(tenantId, botId, deps);
    if (bot.tenantId !== tenantId) {
      throw new ActorNotInChannelError(
        `Bot ${pythonRepr(botId)} does not belong to tenant ${pythonRepr(tenantId)}.`
      );
    }
    participants.push({ kind: "bot", actorId: botId });
  }
  if (kind === "direct") {
    for (const existing of await deps.store.listChannels(tenantId, userId)) {
      const existingBotIds = existing.participants.filter((participant) => participant.kind === "bot").map((participant) => participant.actorId);
      if (existing.kind === "direct" && existingBotIds.length === uniqueBotIds.length && existingBotIds.every((botId, index) => botId === uniqueBotIds[index])) {
        return existing;
      }
    }
  }
  const channelId = kind === "direct" ? directChannelId(tenantId, userId, uniqueBotIds[0]) : deps.ids.next();
  let channel = {
    channelId,
    tenantId,
    kind,
    name: normalizedName,
    participants,
    nextSeq: 1
  };
  if (kind === "direct") {
    channel = await deps.store.putChannelIfAbsent(channel);
  } else {
    await deps.store.putChannel(channel);
  }
  if (idempotencyKey !== null) {
    await deps.store.putChannelIdempotency(tenantId, idempotencyKey, channel);
  }
  return channel;
}
async function getChannel(tenantId, channelId, deps) {
  const record = await deps.store.getChannel(tenantId, channelId);
  if (record === null) {
    throw new ChannelNotFoundError(`Channel ${pythonRepr(channelId)} does not exist.`);
  }
  return record;
}
function primaryHumanParticipant(channel) {
  for (const participant of channel.participants) {
    if (participant.kind === "human") {
      return participant.actorId;
    }
  }
  throw new ActorNotInChannelError(`Channel ${pythonRepr(channel.channelId)} has no human participants.`);
}
async function requireChannelTenant(channelId, tenantId, deps) {
  const channel = await deps.store.getChannel(tenantId, channelId);
  if (channel !== null) {
    return channel;
  }
  const owningTenant = await deps.store.resolveChannelTenant(channelId);
  if (owningTenant !== null && owningTenant !== tenantId) {
    throw new ChannelTenantMismatchError(
      `Tenant ${pythonRepr(tenantId)} does not own channel ${pythonRepr(channelId)}.`
    );
  }
  throw new ChannelNotFoundError(`Channel ${pythonRepr(channelId)} does not exist.`);
}

// conversation/src/policy/dogwood/dogwood-module.ts
import { createRequire } from "node:module";
var loadedModule = null;
var moduleTrapped = false;
function loadDogwoodModule() {
  if (moduleTrapped) throw new Error("The Dogwood module trapped earlier in this process and is no longer usable.");
  loadedModule ??= createRequire(import.meta.url)("@aws/dogwood-wasm");
  return loadedModule;
}

// conversation/src/observability/embedded-metric.ts
var CLOUDWATCH_NAMESPACE_PREFIX = "Chatticus";
function metricNamespaceOfCurrentEnvironment() {
  return `${CLOUDWATCH_NAMESPACE_PREFIX}/${process.env.CHATTICUS_ENVIRONMENT || "local"}`;
}
function writeEmbeddedMetric(request) {
  const dimensions = request.dimensions ?? {};
  try {
    console.log(
      JSON.stringify({
        _aws: {
          Timestamp: Date.now(),
          CloudWatchMetrics: [
            {
              Namespace: metricNamespaceOfCurrentEnvironment(),
              Dimensions: [Object.keys(dimensions)],
              Metrics: [{ Name: request.metricName, Unit: request.metricUnit }]
            }
          ]
        },
        ...dimensions,
        ...request.properties ?? {},
        [request.metricName]: request.metricValue
      })
    );
  } catch {
    return;
  }
}

// conversation/src/turn/turn-outcome-metric.ts
function recordOperatorPolicyUnavailableMetric() {
  writeEmbeddedMetric({ metricName: "OperatorPolicyUnavailable", metricValue: 1, metricUnit: "Count" });
}

// conversation/src/policy/dogwood/access-policy.ts
var ACCESS_POLICY_SOURCE = `
@id("participants_read_and_post")
permit (principal, action in [Chatticus::Action::"read_channel", Chatticus::Action::"post_channel"], resource)
when { principal in resource };

@id("owners_and_participants_add_people")
permit (principal, action == Chatticus::Action::"add_channel_person", resource)
when { principal.role == "owner" || principal in resource };

@id("never_cross_an_organization")
forbid (principal, action, resource)
unless { principal.organization == resource.organization };
`;
var ACCESS_ACTION_SCHEMA = `namespace Chatticus {
  entity Channel { organization: String };
  entity Actor in [Channel] { kind: String, organization: String, role: String };
  action "read_channel" appliesTo { principal: [Actor], resource: [Channel], context: {} };
  action "post_channel" appliesTo { principal: [Actor], resource: [Channel], context: {} };
  action "add_channel_person" appliesTo { principal: [Actor], resource: [Channel], context: {} };
}`;
var RULE_IDENTIFIERS = [...ACCESS_POLICY_SOURCE.matchAll(/@id\("([^"]+)"\)/g)].map((match) => match[1]);
var DECISIONS_BEFORE_HISTORY_RESET = 1e3;
var sharedAuthorizer = null;
var lastTimestampSeconds = 0;
function authorizerForAccess() {
  if (sharedAuthorizer !== null && sharedAuthorizer.decisionCount >= DECISIONS_BEFORE_HISTORY_RESET) {
    sharedAuthorizer.free();
    sharedAuthorizer = null;
  }
  sharedAuthorizer ??= new (loadDogwoodModule()).DogwoodAuthorizer(ACCESS_POLICY_SOURCE, ACCESS_ACTION_SCHEMA);
  return sharedAuthorizer;
}
var actorOfPrincipal = (principal) => principal.userId === null ? null : { kind: "human", id: principal.userId, organization: principal.tenantId, role: principal.role ?? "none" };
function decideActorChannelAccess(actor, channel, action, now = /* @__PURE__ */ new Date()) {
  try {
    const channelEntity = { type: "Chatticus::Channel", id: channel.channelId };
    const takesPart = channel.participants.some((participant) => participant.kind === actor.kind && participant.actorId === actor.id);
    const actorEntity = {
      type: "Chatticus::Actor",
      id: `${actor.kind}:${actor.id}`,
      attrs: { kind: actor.kind, organization: actor.organization, role: actor.role },
      parents: takesPart ? [channelEntity] : []
    };
    const timestampSeconds = Math.max(Math.floor(now.getTime() / 1e3), lastTimestampSeconds);
    lastTimestampSeconds = timestampSeconds;
    const decision = authorizerForAccess().isAuthorized({
      action: `Chatticus::Action::${action}`,
      kind: "request",
      timestamp: timestampSeconds,
      principal: { type: actorEntity.type, id: actorEntity.id },
      resource: channelEntity,
      logged: {},
      context: {},
      entities: [actorEntity, { ...channelEntity, attrs: { organization: channel.tenantId } }]
    });
    if (decision?.allowed === true) return { allowed: true };
    return {
      allowed: false,
      decidingRules: (decision?.determining_rules ?? []).flatMap((index) => RULE_IDENTIFIERS[index] ?? []),
      unavailable: decision === void 0 || decision.errors.length > 0
    };
  } catch (error) {
    console.error(JSON.stringify({ event: "access_policy_error", error: String(error) }));
    recordOperatorPolicyUnavailableMetric();
    return { allowed: false, decidingRules: [], unavailable: true };
  }
}
function decideChannelAccess(principal, channel, action, now = /* @__PURE__ */ new Date()) {
  const actor = actorOfPrincipal(principal);
  if (actor === null) return { allowed: false, decidingRules: [], unavailable: false };
  return decideActorChannelAccess(actor, channel, action, now);
}

// conversation/src/http/acting-user.ts
function assertActingUserId(principal, actingUserId) {
  if (principal.userId === null || actingUserId !== principal.userId) {
    throw new PrincipalHttpError(403, "the acting user must be the signed-in user");
  }
}
function assertAccessPolicyAllows(principal, channel, action) {
  const verdict = decideChannelAccess(principal, channel, action);
  if (verdict.allowed) return;
  if (verdict.unavailable) throw new PrincipalHttpError(503, "authorization is unavailable; try again");
  throw new PrincipalHttpError(403, "the signed-in user is not a participant of this channel");
}
async function assertCallerParticipatesInChannel(principal, tenantId, channelId, deps) {
  const channel = await deps.store.getChannel(tenantId, channelId);
  if (channel === null) {
    return;
  }
  assertAccessPolicyAllows(principal, channel, "read_channel");
}

// conversation/src/auth/integration-test.ts
import { createHmac, timingSafeEqual } from "node:crypto";

// conversation/src/domain/organizations.ts
var DEFAULT_MONTHLY_AWS_SPEND_CEILING_USD = Decimal.parse("50.00");

// conversation/src/acceptance/sigv4.ts
import { SignatureV4 } from "@aws-sdk/signature-v4";
import { HttpRequest } from "@smithy/protocol-http";
import { Sha256 } from "@aws-crypto/sha256-js";

// conversation/src/auth/integration-test.ts
function currentTime(config) {
  return config.now === null ? /* @__PURE__ */ new Date() : config.now();
}
function parseIntegrationTestToken(token) {
  const separatorIndex = token.lastIndexOf(".");
  if (separatorIndex === -1) {
    return null;
  }
  return [token.slice(0, separatorIndex), token.slice(separatorIndex + 1)];
}
function verifyIntegrationTestToken(token, config) {
  const parsed = parseIntegrationTestToken(token);
  if (parsed === null) {
    return null;
  }
  const [payloadSegment, signature] = parsed;
  const expected = Buffer.from(createHmac("sha256", config.hmacSecret).update(payloadSegment).digest("hex"));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    return null;
  }
  let payload;
  try {
    const decoded = JSON.parse(Buffer.from(payloadSegment, "base64url").toString("utf8"));
    if (typeof decoded !== "object" || decoded === null || Array.isArray(decoded)) {
      return null;
    }
    payload = decoded;
  } catch {
    return null;
  }
  if (payload["kind"] !== "integration_test") {
    return null;
  }
  if (payload["tenant_id"] !== config.tenantId) {
    return null;
  }
  if (payload["user_id"] !== config.userId) {
    return null;
  }
  const expiresAt = payload["exp"];
  if (typeof expiresAt !== "number" || !Number.isInteger(expiresAt)) {
    return null;
  }
  if (expiresAt <= Math.floor(currentTime(config).getTime() / 1e3)) {
    return null;
  }
  return payload;
}
async function resolveIntegrationTestPrincipal(directory, tenantId, token, config) {
  if (verifyIntegrationTestToken(token, config) === null) {
    throw new PrincipalHttpError(403, "invalid integration test credential");
  }
  if (tenantId !== config.tenantId) {
    throw new PrincipalHttpError(403, "integration test credential tenant mismatch");
  }
  const membership = await directory.getMembership(tenantId, config.userId);
  if (membership === null) {
    throw new PrincipalHttpError(
      403,
      `User '${config.userId}' is not a member of organization '${tenantId}'.`
    );
  }
  return {
    kind: "integration",
    tenantId,
    userId: config.userId,
    workerId: null,
    organizationStatus: await directory.getOrganizationStatus(tenantId),
    role: membership.role
  };
}
function integrationTestAuthenticator(directory, config) {
  return async (tenantId, token) => {
    if (verifyIntegrationTestToken(token, config) === null) {
      return null;
    }
    return resolveIntegrationTestPrincipal(directory, tenantId, token, config);
  };
}

// conversation/src/auth/membership-cache.ts
var MembershipCache = class _MembershipCache {
  static maximumEntries = 1e3;
  static timeToLiveMilliseconds = 3e4;
  entries = /* @__PURE__ */ new Map();
  clock;
  constructor(clock) {
    this.clock = clock;
  }
  get(tenantId, userId) {
    const key = `${tenantId}:${userId}`;
    const entry = this.entries.get(key);
    if (entry === void 0) {
      return void 0;
    }
    if (this.clock.nowMilliseconds() >= entry.expiresAt) {
      this.entries.delete(key);
      return void 0;
    }
    return entry.value;
  }
  set(tenantId, userId, value) {
    const key = `${tenantId}:${userId}`;
    this.entries.delete(key);
    if (this.entries.size >= _MembershipCache.maximumEntries) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey !== void 0) {
        this.entries.delete(oldestKey);
      }
    }
    this.entries.set(key, {
      value,
      expiresAt: this.clock.nowMilliseconds() + _MembershipCache.timeToLiveMilliseconds
    });
  }
  clear() {
    this.entries.clear();
  }
  get size() {
    return this.entries.size;
  }
};

// conversation/src/auth/worker-credentials.ts
import { createHash as createHash2, randomBytes, timingSafeEqual as timingSafeEqual2 } from "node:crypto";
var TOKEN_SEPARATOR = ".";
function workerIdOfToken(token) {
  const index = token.lastIndexOf(TOKEN_SEPARATOR);
  return index <= 0 ? null : token.slice(0, index);
}
function hashWorkerToken(token) {
  return createHash2("sha256").update(token).digest("hex");
}
function verifyWorkerTokenHash(token, tokenHash) {
  const expected = Buffer.from(hashWorkerToken(token));
  const actual = Buffer.from(tokenHash);
  return expected.length === actual.length && timingSafeEqual2(expected, actual);
}

// conversation/src/domain/workers.ts
var MAX_CLAIMED_WORKER_ID_LENGTH = 200;
async function verifyWorkerToken(tenantId, token, deps) {
  const claimedWorkerId = workerIdOfToken(token);
  if (claimedWorkerId === null || claimedWorkerId.length > MAX_CLAIMED_WORKER_ID_LENGTH) {
    return null;
  }
  const worker = await deps.store.getWorker(tenantId, claimedWorkerId);
  return worker !== null && verifyWorkerTokenHash(token, worker.tokenHash) ? worker.workerId : null;
}

// conversation/src/auth/store-principal-directory.ts
var StorePrincipalDirectory = class {
  store;
  constructor(store) {
    this.store = store;
  }
  async getIdentityByEmail(email) {
    const identity = await this.store.getIdentityByEmail(email);
    if (identity === null) {
      return null;
    }
    return { userId: identity.userId };
  }
  async getMembership(tenantId, userId) {
    return this.store.getMembership(tenantId, userId);
  }
  async getOrganizationStatus(tenantId) {
    const organization = await this.store.getOrganization(tenantId);
    if (organization === null) {
      throw new OrganizationNotFoundError(`Organization ${JSON.stringify(tenantId)} is unknown.`);
    }
    return organization.status;
  }
  async verifyWorkerToken(tenantId, token) {
    return verifyWorkerToken(tenantId, token, { store: this.store });
  }
};

// conversation/src/http/user-principal.ts
function createUserMembershipCache(clock) {
  return new MembershipCache({ nowMilliseconds: () => clock.now().getTime() });
}
async function resolveUserPrincipal(c, deps, options = { requireEnabledMember: true }) {
  if (deps.resolveHostPrincipal !== void 0) {
    const principal = await deps.resolveHostPrincipal(c.req.raw);
    if (principal === null) return c.json({ detail: "host identity is not authorized" }, 401);
    if (principal.kind !== "user" || principal.userId === null || !principal.userId.trim() || !principal.tenantId.trim() || principal.organizationStatus !== "enabled") {
      return c.json({ detail: "host identity is not authorized" }, 403);
    }
    if (options.requireEnabledMember && principal.role !== "owner" && principal.role !== "member") {
      return c.json({ detail: "host identity is not authorized" }, 403);
    }
    return principal;
  }
  if (deps.verifier === null) {
    return c.json({ detail: "Cognito verifier is not configured." }, 503);
  }
  const directory = new StorePrincipalDirectory(deps.store);
  return resolvePrincipal(c.req.raw, {
    verifier: deps.verifier,
    directory,
    membershipCache: deps.membershipCache,
    requireEnabledMember: options.requireEnabledMember,
    ...deps.integrationTest === null ? {} : { integrationTestAuthenticator: integrationTestAuthenticator(directory, deps.integrationTest) }
  });
}
function isRefusal(result) {
  return result instanceof Response;
}
function pathParameter(c, name) {
  const value = c.req.param(name);
  if (value === void 0) {
    throw new Error(`Route is missing path parameter ${name}.`);
  }
  return value;
}

// conversation/src/http/routes/channels.ts
function channelPayload(channel) {
  return {
    channel_id: channel.channelId,
    tenant_id: channel.tenantId,
    user_id: primaryHumanParticipant(channel),
    kind: channel.kind,
    name: channel.name,
    participants: channel.participants.map((participant) => ({
      kind: participant.kind,
      actor_id: participant.actorId
    }))
  };
}

// conversation/src/domain/messages.ts
import { createHash as createHash3, randomUUID } from "node:crypto";

// conversation/src/store/codecs/channel.ts
var MESSAGE_BODY_INLINE_BYTES = 25e4;

// conversation/src/pi/mailbox.ts
import {
  ConditionalCheckFailedException,
  DeleteItemCommand,
  PutItemCommand,
  QueryCommand,
  UpdateItemCommand
} from "@aws-sdk/client-dynamodb";
var mailboxPartitionKey = (tenantId, botId, channelId) => `MB#${tenantId}#${botId}#${channelId}`;
var mailboxSortKey = (seq) => String(seq).padStart(10, "0");
async function allocateSeq(store, tenantId, channelId) {
  const result = await store.client.send(
    new UpdateItemCommand({
      TableName: store.tableName,
      Key: { pk: { S: `${tenantId}#channel#${channelId}` }, sk: { S: "meta" } },
      UpdateExpression: "SET next_seq = if_not_exists(next_seq, :one) + :one",
      ExpressionAttributeValues: { ":one": { N: "1" } },
      ReturnValues: "UPDATED_NEW"
    })
  );
  const updated = result.Attributes?.next_seq?.N;
  if (updated === void 0) throw new Error(`seq allocation returned no value for channel ${channelId}`);
  return Number(updated) - 1;
}
var mailboxItemAttributes = (item) => ({
  ...item.origin === void 0 ? {} : { origin: { S: JSON.stringify(item.origin) } },
  ...Buffer.byteLength(item.body, "utf8") > MESSAGE_BODY_INLINE_BYTES ? { body_in_record: { BOOL: true } } : {},
  pk: { S: mailboxPartitionKey(item.tenantId, item.botId, item.channelId) },
  sk: { S: mailboxSortKey(item.seq) },
  tenant_id: { S: item.tenantId },
  bot_id: { S: item.botId },
  channel_id: { S: item.channelId },
  seq: { N: String(item.seq) },
  message_id: { S: item.messageId },
  author_kind: { S: item.authorKind },
  author_id: { S: item.authorId },
  addressed_to_bot_id: { S: item.addressedToBotId ?? "" },
  body: { S: Buffer.byteLength(item.body, "utf8") > MESSAGE_BODY_INLINE_BYTES ? "" : item.body },
  created_at: { S: item.createdAt }
});
var MAILBOX_PUT_CONDITION = "attribute_not_exists(sk) OR message_id = :messageId";
async function put(store, item) {
  try {
    await store.client.send(
      new PutItemCommand({
        TableName: store.tableName,
        Item: mailboxItemAttributes(item),
        ConditionExpression: MAILBOX_PUT_CONDITION,
        ExpressionAttributeValues: { ":messageId": { S: item.messageId } }
      })
    );
  } catch (error) {
    if (error instanceof ConditionalCheckFailedException) {
      throw new Error(`mailbox seq ${item.seq} already holds a different message`, { cause: error });
    }
    throw error;
  }
}

// conversation/src/policy/capability-policy.ts
var EgressClass = {
  None: "none",
  ApprovedOriginFetch: "approved_origin_fetch",
  StructuredSend: "structured_send",
  FileTransfer: "file_transfer"
};
var TaskCapabilityGrant = class {
  tools;
  origins;
  recipients;
  fileScopes;
  egressClasses;
  ingestClasses;
  constructor(tools, origins, recipients, fileScopes, egressClasses, ingestClasses) {
    this.tools = tools;
    this.origins = origins;
    this.recipients = recipients;
    this.fileScopes = fileScopes;
    this.egressClasses = egressClasses;
    this.ingestClasses = ingestClasses;
  }
};
function householdConversationGrant() {
  return new TaskCapabilityGrant(
    /* @__PURE__ */ new Set(["read_workspace", "write_workspace", "edit_workspace", "run_terminal"]),
    /* @__PURE__ */ new Set(),
    /* @__PURE__ */ new Set(),
    /* @__PURE__ */ new Set(["/workspace"]),
    /* @__PURE__ */ new Set([EgressClass.ApprovedOriginFetch]),
    /* @__PURE__ */ new Set()
  );
}

// conversation/src/domain/turns.ts
var TURN_DEADLINE_SECONDS = 120;
var TURN_EVENT_TTL_SECONDS = 24 * 60 * 60;
async function getTurn(deps, tenantId, turnId) {
  const turn = await deps.store.getTurn(tenantId, turnId);
  if (turn === null) {
    throw new TurnNotFoundError(`Turn ${pythonRepr(turnId)} does not exist.`);
  }
  return turn;
}
async function listTurnEvents(deps, tenantId, turnId, afterSeq) {
  await getTurn(deps, tenantId, turnId);
  return deps.store.listEvents(tenantId, turnId, afterSeq);
}

// host-protocol/src/schemas.ts
import { z } from "zod";
var hostCapabilitySchema = z.enum(["model", "workspace", "browser"]);
var regateKindSchema = z.enum(["browse", "read", "write", "edit", "terminal"]);
var hostOptionalCapabilitySchema = z.literal("browser");
var computerStateRequestSchema = z.object({
  stopped: z.boolean().optional(),
  start_generation: z.number().int().positive().optional(),
  disk_matches_published: z.boolean().optional(),
  capability_ready: hostCapabilitySchema.optional(),
  capability_unavailable: hostOptionalCapabilitySchema.optional()
}).strict().refine((body) => body.start_generation === void 0 || body.stopped === true, {
  message: "start_generation is only valid with stopped true"
}).refine((body) => body.disk_matches_published === void 0 || body.stopped === true, {
  message: "disk_matches_published is only valid with stopped true"
}).refine((body) => body.stopped !== void 0 || body.capability_ready !== void 0 || body.capability_unavailable !== void 0, {
  message: "stopped, capability_ready or capability_unavailable is required"
});
var snapshotHydratedRequestSchema = z.object({ worker_id: z.string().min(1) }).strict();
var snapshotPublishedRequestSchema = z.object({
  worker_id: z.string().min(1),
  checksum: z.string().min(1),
  snapshot_uri: z.string().min(1).optional()
}).strict();
var claimActionRequestSchema = z.object({}).strict();
var renewActionRequestSchema = z.object({}).strict();
var actionResultRequestSchema = z.union([
  z.object({ result: z.string() }).strict(),
  z.object({ error: z.string() }).strict()
]);
var regateActionRequestSchema = z.object({
  kind: regateKindSchema,
  target: z.string().min(1)
}).strict();
var heartbeatRequestSchema = z.object({}).strict();
var actionEnvelopeSchema = z.looseObject({
  tool: z.string(),
  idempotent: z.boolean(),
  path: z.string().optional(),
  cwd: z.string().optional(),
  origin: z.string().optional()
});
var hostActionSchema = z.object({
  action_id: z.string(),
  turn_id: z.string(),
  call_id: z.string(),
  tool_name: z.string(),
  arguments: z.record(z.string(), z.string()),
  gate: z.string(),
  envelope: actionEnvelopeSchema,
  status: z.string(),
  lease_expires_at: z.string().nullable()
});
var claimActionResponseSchema = z.object({ action: hostActionSchema.nullable() });
var renewActionResponseSchema = z.object({ action: hostActionSchema });
var actionResultResponseSchema = z.object({
  status: z.literal("ok"),
  action_id: z.string(),
  turn_id: z.string(),
  turn_resumed: z.boolean()
});
var regateActionResponseSchema = z.object({ status: z.literal("ok") });
var hostComputerSchema = z.object({
  computer_id: z.string(),
  tenant_id: z.string(),
  stopped: z.boolean(),
  policy: z.string(),
  host_start_generation: z.number(),
  model_ready: z.boolean(),
  workspace_ready: z.boolean(),
  browser_ready: z.boolean(),
  browser_unavailable: z.boolean().optional(),
  snapshot_generation: z.number(),
  disk_dirty: z.boolean(),
  hydrate_required: z.boolean(),
  snapshot_uri: z.string().optional(),
  snapshot_checksum: z.string().optional(),
  intended_host_worker_id: z.string().optional()
});
var hostStatusResponseSchema = z.object({ status: z.string() });

// conversation/src/turn/probes.ts
var WAITING_LIMIT_SECONDS = 15 * 60;
function logicalEnqueueId(turnId, recoveryAttempt) {
  if (recoveryAttempt === void 0) return `${turnId}#initial`;
  return `${turnId}#recovery-${recoveryAttempt}`;
}
async function requestLogicalEnqueue(deps, job, enqueueId, fence) {
  deps.faults?.maybeCrash("logical_enqueue", "before");
  if (!await deps.recorder.recordLogicalEnqueue(job.tenantId, job.turnId, enqueueId, fence)) return false;
  deps.faults?.maybeCrash("logical_enqueue", "after");
  await deps.turnRuns.enqueue(job);
  return true;
}

// conversation/src/domain/messages.ts
function scopedPostIdempotencyKey(request) {
  if (request.idempotencyKey === null) return null;
  return createHash3("sha256").update(JSON.stringify([request.tenantId, request.channelId, request.authorKind, request.authorId, request.idempotencyKey])).digest("hex");
}
function postRequestFingerprint(request) {
  return createHash3("sha256").update(JSON.stringify([
    request.tenantId,
    request.channelId,
    request.authorKind,
    request.authorId,
    request.body,
    request.addressedToBotId,
    request.enqueueTurn !== false
  ])).digest("hex");
}
var CLOSING_POLL_ATTEMPTS = 100;
var DEFAULT_CLOSING_POLL_MILLISECONDS = 50;
function requireParticipant(channel, kind, actorId) {
  const verdict = decideActorChannelAccess({ kind, id: actorId, organization: channel.tenantId, role: "none" }, channel, "post_channel");
  if (verdict.allowed) return;
  if (verdict.unavailable) throw new Error("authorization is unavailable; try again");
  throw new ActorNotInChannelError(
    `${kind} ${pythonRepr(actorId)} is not a participant of channel ${pythonRepr(channel.channelId)}.`
  );
}
var sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));
async function admitAddressedMessage(deps, channel, message, botId, addressedItem, options) {
  const pollMilliseconds = deps.closingPollMilliseconds ?? DEFAULT_CLOSING_POLL_MILLISECONDS;
  for (let attempt = 0; attempt < CLOSING_POLL_ATTEMPTS; attempt += 1) {
    const open = await deps.turns.openTurn(channel.tenantId, channel.channelId, botId);
    if (open !== null && open.active && !open.closing) {
      if (await deps.turns.steerTurn(open.pointerTurnId, addressedItem, options.fence)) {
        return { turnId: open.pointerTurnId, started: false, kind: "steered" };
      }
      continue;
    }
    if (open !== null && open.active && open.closing) {
      await sleep(pollMilliseconds);
      continue;
    }
    const turnId = options.reservedTurnId ?? deps.ids.next();
    await deps.turnProbes.send(
      { tenantId: channel.tenantId, turnId, kind: "deadline", expectAttempt: 0 },
      TURN_DEADLINE_SECONDS
    );
    const started = await deps.turns.startTurn({
      tenantId: channel.tenantId,
      channelId: channel.channelId,
      botId,
      turnId,
      promptMessageSeq: message.seq,
      promptAuthorId: message.authorId,
      grant: message.authorKind === "human" ? householdConversationGrant() : null,
      createdAt: message.createdAt,
      startedEventId: options.startedEventId ?? deps.ids.next(),
      expectedPointerTurnId: open === null ? null : open.pointerTurnId,
      initialItem: addressedItem,
      ...options.fence === void 0 ? {} : { reservationFence: { ...options.fence, now: deps.clock.now() } }
    });
    if (started) {
      deps.faults?.maybeCrash("message_commit", "after");
      return { turnId, started: true, kind: "started" };
    }
  }
  throw new Error(
    `Bot ${pythonRepr(botId)} on channel ${pythonRepr(channel.channelId)} did not accept a new turn; its previous turn is still closing.`
  );
}
async function postMessage(deps, request) {
  const idempotencyKey = scopedPostIdempotencyKey(request);
  const channel = await requireChannelTenant(request.channelId, request.tenantId, deps);
  requireParticipant(channel, request.authorKind, request.authorId);
  if (request.addressedToBotId !== null) {
    requireParticipant(channel, "bot", request.addressedToBotId);
  }
  deps.faults?.maybeCrash("message_commit", "before");
  let reservation = null;
  if (idempotencyKey !== null) {
    const candidate = {
      ownerId: randomUUID(),
      messageId: deps.ids.next(),
      createdAt: deps.clock.now(),
      leaseExpiresAt: new Date(deps.clock.now().getTime() + 3e4),
      reservedTurnId: request.addressedToBotId === null ? null : deps.ids.next(),
      startedEventId: request.addressedToBotId === null ? null : deps.ids.next()
    };
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const result = await deps.store.reservePostIdempotency(
        request.tenantId,
        idempotencyKey,
        postRequestFingerprint(request),
        candidate,
        deps.clock.now()
      );
      if (result.state === "conflict") {
        throw new IdempotencyKeyReuseError("The idempotency key was already used with a different message payload.");
      }
      if (result.state === "completed") return result.result;
      if (result.state === "owner") {
        reservation = result.reservation;
        break;
      }
      await sleep(10);
    }
    if (reservation === null) {
      throw new IdempotencyReservationBusyError("The message request is already being processed; retry with the same key.");
    }
  }
  const allocatedSeq = reservation?.seq ?? await allocateSeq(deps.mailbox, channel.tenantId, channel.channelId);
  let seq = allocatedSeq;
  if (reservation !== null) {
    const savedSeq = await deps.store.setPostIdempotencySequence(
      request.tenantId,
      idempotencyKey,
      reservation.ownerId,
      allocatedSeq,
      deps.clock.now()
    );
    if (savedSeq === null) {
      throw new IdempotencyReservationBusyError("The message reservation was reclaimed before its sequence was saved.");
    }
    seq = savedSeq;
  }
  const message = {
    messageId: reservation?.messageId ?? deps.ids.next(),
    channelId: channel.channelId,
    tenantId: channel.tenantId,
    seq,
    authorKind: request.authorKind,
    authorId: request.authorId,
    body: request.body,
    addressedToBotId: request.addressedToBotId,
    createdAt: reservation?.createdAt ?? deps.clock.now(),
    ...request.origin === void 0 ? {} : { origin: request.origin }
  };
  await deps.store.putMessage(message);
  const itemFor = (botId) => ({
    tenantId: channel.tenantId,
    botId,
    channelId: channel.channelId,
    seq,
    messageId: message.messageId,
    authorKind: message.authorKind,
    authorId: message.authorId,
    addressedToBotId: message.addressedToBotId,
    body: message.body,
    createdAt: message.createdAt.toISOString(),
    ...message.origin === void 0 ? {} : { origin: message.origin }
  });
  const participatingBotIds = channel.participants.filter((participant) => participant.kind === "bot").map((participant) => participant.actorId);
  for (const botId of participatingBotIds) {
    if (botId !== request.addressedToBotId) {
      await put(deps.mailbox, itemFor(botId));
    }
  }
  let turnId = null;
  if (request.addressedToBotId !== null) {
    let admission = reservation?.admission === null || reservation?.admission === void 0 ? null : { ...reservation.admission, started: reservation.admission.kind === "started" };
    if (admission === null) {
      admission = await admitAddressedMessage(
        deps,
        channel,
        message,
        request.addressedToBotId,
        itemFor(request.addressedToBotId),
        {
          reservedTurnId: reservation?.reservedTurnId,
          startedEventId: reservation?.startedEventId,
          ...reservation === null || idempotencyKey === null ? {} : {
            fence: { tenantId: request.tenantId, idempotencyKey, ownerId: reservation.ownerId, now: deps.clock.now() }
          }
        }
      );
    }
    turnId = admission.turnId;
    if (reservation?.admission?.kind === "started") {
      await deps.turnProbes.send(
        { tenantId: channel.tenantId, turnId: admission.turnId, kind: "deadline", expectAttempt: 0 },
        TURN_DEADLINE_SECONDS
      );
    }
    if (admission.kind === "started" && request.enqueueTurn !== false) {
      const fence = reservation === null || idempotencyKey === null ? void 0 : {
        tenantId: request.tenantId,
        idempotencyKey,
        ownerId: reservation.ownerId,
        now: deps.clock.now()
      };
      await requestLogicalEnqueue(
        { recorder: deps.turns, turnRuns: deps.turnRuns, faults: deps.faults },
        {
          tenantId: channel.tenantId,
          channelId: channel.channelId,
          botId: request.addressedToBotId,
          turnId: admission.turnId,
          requiredCapabilities: ["cpu"]
        },
        logicalEnqueueId(admission.turnId),
        fence
      );
    }
  }
  if (idempotencyKey !== null) {
    const completed = await deps.store.completePostIdempotency(
      request.tenantId,
      idempotencyKey,
      reservation.ownerId,
      message,
      turnId,
      deps.clock.now()
    );
    if (!completed) throw new IdempotencyReservationBusyError("The message reservation expired before completion; retry with the same key.");
  }
  return { message, turnId };
}
async function listMessages(deps, request) {
  const channel = await requireChannelTenant(request.channelId, request.tenantId, deps);
  return deps.store.listMessages(channel.tenantId, channel.channelId, request.afterSeq ?? 0);
}

// conversation/src/http/routes/messages.ts
function tenantIdForRequest(c, principal, deps) {
  const tenantId = deps.tenantIdForPrincipal?.(principal) ?? pathParameter(c, "tenant_id");
  if (!tenantId.trim()) throw new Error("The host principal did not provide a tenant scope.");
  return tenantId;
}
function originPayload(origin) {
  return {
    binding_id: origin.bindingId,
    provider: origin.provider,
    external_message_id: origin.externalMessageId,
    conversation_key: origin.conversationKey,
    sender_external_id: origin.senderExternalId,
    assertion: origin.assertion
  };
}
function messagePayload(message) {
  return {
    message_id: message.messageId,
    channel_id: message.channelId,
    tenant_id: message.tenantId,
    seq: message.seq,
    author_kind: message.authorKind,
    author_id: message.authorId,
    body: message.body,
    addressed_to_bot_id: message.addressedToBotId,
    created_at: message.createdAt.toISOString(),
    ...message.origin === void 0 ? {} : { origin: originPayload(message.origin) },
    ...message.activity === void 0 ? {} : { activity: message.activity },
    ...message.deletedAt === void 0 ? {} : { deleted_at: message.deletedAt.toISOString() }
  };
}
function parsePostMessageBody(raw) {
  if (typeof raw !== "object" || raw === null) {
    return null;
  }
  const body = raw;
  if (body.author_kind !== "human" && body.author_kind !== "bot") {
    return null;
  }
  if (typeof body.author_id !== "string" || typeof body.body !== "string") {
    return null;
  }
  const addressed = body.addressed_to_bot_id ?? null;
  if (addressed !== null && typeof addressed !== "string") {
    return null;
  }
  const enqueueTurn = body.enqueue_turn ?? true;
  if (typeof enqueueTurn !== "boolean") {
    return null;
  }
  return {
    authorKind: body.author_kind,
    authorId: body.author_id,
    body: body.body,
    addressedToBotId: addressed,
    enqueueTurn
  };
}
async function postChannelMessageHandler(c, deps) {
  const principal = await resolveUserPrincipal(c, deps);
  if (isRefusal(principal)) {
    return principal;
  }
  const body = parsePostMessageBody(await c.req.json().catch(() => null));
  if (body === null) {
    return c.json({ detail: "author_kind, author_id and body are required" }, 422);
  }
  if (body.authorKind !== "human") {
    return c.json({ detail: "bots post through the executor, not the user message route" }, 403);
  }
  assertActingUserId(principal, body.authorId);
  const result = await postMessage(deps.messages, {
    tenantId: tenantIdForRequest(c, principal, deps),
    channelId: pathParameter(c, "channel_id"),
    authorKind: body.authorKind,
    authorId: body.authorId,
    body: body.body,
    addressedToBotId: body.addressedToBotId,
    idempotencyKey: (c.req.header("Idempotency-Key") ?? "").trim() || null,
    enqueueTurn: body.enqueueTurn
  });
  return c.json({ message: messagePayload(result.message), turn_id: result.turnId }, 200);
}
async function listChannelMessagesHandler(c, deps) {
  const principal = await resolveUserPrincipal(c, deps);
  if (isRefusal(principal)) {
    return principal;
  }
  const tenantId = tenantIdForRequest(c, principal, deps);
  await assertCallerParticipatesInChannel(principal, tenantId, pathParameter(c, "channel_id"), deps.messages);
  const after = Number(c.req.query("after") ?? "0");
  if (!Number.isInteger(after) || after < 0) {
    return c.json({ detail: "after must be a non-negative integer" }, 422);
  }
  const messages = await listMessages(deps.messages, {
    tenantId,
    channelId: pathParameter(c, "channel_id"),
    afterSeq: after
  });
  return c.json({ messages: messages.map(messagePayload) }, 200);
}

// conversation/src/http/routes/turns.ts
function turnEventPayload(event) {
  const payload = {
    kind: event.kind,
    seq: event.seq,
    event_id: event.eventId,
    turn_id: event.turnId,
    channel_id: event.channelId
  };
  if (event.token !== void 0) {
    payload.token = event.token;
  }
  if (event.messageSeq !== void 0) {
    payload.message_seq = event.messageSeq;
  }
  if (event.body !== void 0) {
    payload.body = event.body;
  }
  if (event.pendingComputerTool !== void 0) {
    payload.pending_computer_tool = {
      action_id: event.pendingComputerTool.actionId,
      tool_name: event.pendingComputerTool.toolName,
      arguments: { ...event.pendingComputerTool.arguments }
    };
  }
  if (event.attemptId !== void 0) {
    payload.attempt_id = event.attemptId;
  }
  if (event.tool !== void 0) payload.tool = event.tool;
  if (event.callId !== void 0) payload.call_id = event.callId;
  if (event.summary !== void 0) payload.summary = event.summary;
  if (event.toolArguments !== void 0) payload.arguments = { ...event.toolArguments };
  if (event.argumentsTruncated !== void 0) payload.arguments_truncated = event.argumentsTruncated;
  if (event.ok !== void 0) payload.ok = event.ok;
  if (event.output !== void 0) payload.output = event.output;
  if (event.outputTruncated !== void 0) payload.output_truncated = event.outputTruncated;
  if (event.kind === "tool.result") payload.duration_ms = event.durationMs ?? null;
  if (event.text !== void 0) payload.text = event.text;
  if (event.detail !== void 0) payload.detail = event.detail;
  return payload;
}
async function readableTurn(c, deps) {
  const principal = await resolveUserPrincipal(c, deps);
  if (isRefusal(principal)) {
    return principal;
  }
  const tenantId = deps.tenantIdForPrincipal?.(principal) ?? pathParameter(c, "tenant_id");
  if (!tenantId.trim()) throw new Error("The host principal did not provide a tenant scope.");
  const turnId = pathParameter(c, "turn_id");
  try {
    const turn = await getTurn(deps.turns, tenantId, turnId);
    const channel = await getChannel(tenantId, turn.channelId, deps);
    assertAccessPolicyAllows(principal, channel, "read_channel");
    return turn;
  } catch (error) {
    if (error instanceof TurnNotFoundError) {
      throw new TurnAccessDeniedError(`Tenant ${pythonRepr(tenantId)} cannot read turn ${pythonRepr(turnId)}.`);
    }
    throw error;
  }
}
async function listTurnEventsHandler(c, deps) {
  const turn = await readableTurn(c, deps);
  if (turn instanceof Response) {
    return turn;
  }
  const after = Number(c.req.query("after") ?? "0");
  if (!Number.isInteger(after) || after < 0) {
    return c.json({ detail: "after must be a non-negative integer" }, 422);
  }
  const events = await listTurnEvents(deps.turns, turn.tenantId, turn.turnId, after);
  return c.json({ events: events.map(turnEventPayload) }, 200);
}

// conversation/src/http/routes/turn-stream.ts
import { streamSSE } from "hono/streaming";

// conversation/src/http/stream.ts
var DEFAULT_STREAM_TIMING = {
  minimumPollMilliseconds: 50,
  maximumPollMilliseconds: 1e3,
  heartbeatMilliseconds: 15e3,
  idleTimeoutMilliseconds: 6e5,
  maximumLifetimeMilliseconds: 84e4,
  writeStallMilliseconds: 1e4
};
var HEARTBEAT_FRAME = ": heartbeat\n\n";
var wallStreamClock = {
  now: () => Date.now(),
  sleep: (milliseconds, signal) => new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const timer = setTimeout(done, milliseconds);
    function done() {
      clearTimeout(timer);
      signal.removeEventListener("abort", done);
      resolve();
    }
    signal.addEventListener("abort", done, { once: true });
  })
};
var InvalidLastEventIdError = class extends Error {
};
function cursorFromLastEventId(headerValue) {
  if (headerValue === void 0) {
    return 0;
  }
  const stripped = headerValue.trim();
  if (stripped === "") {
    return 0;
  }
  if (!/^[0-9]+$/.test(stripped)) {
    throw new InvalidLastEventIdError(`Last-Event-ID '${headerValue}' is not a sequence.`);
  }
  return Number.parseInt(stripped, 10);
}
function formatEventFrame(kind, seq, payload) {
  return `event: ${kind}
id: ${seq}
data: ${JSON.stringify(payload)}

`;
}
async function writeFrameUnlessStalled(stream, frame, stallMilliseconds, clock) {
  const stallGuard = new AbortController();
  const stalled = clock.sleep(stallMilliseconds, stallGuard.signal, "write-stall").then(() => !stallGuard.signal.aborted);
  const written = stream.write(frame).then(() => false);
  const didStall = await Promise.race([written, stalled]);
  stallGuard.abort();
  return !didStall;
}

// conversation/src/http/routes/turn-stream.ts
var OpenStreamCounter = class {
  openCount = 0;
  /** The number of streams currently open. */
  get open() {
    return this.openCount;
  }
  /** Record one stream opening. */
  opened() {
    this.openCount += 1;
  }
  /** Record one stream ending. */
  closed() {
    this.openCount -= 1;
  }
};
var TERMINAL_KINDS = /* @__PURE__ */ new Set(["turn.completed", "turn.failed", "turn.reconciling"]);
var TERMINAL_KIND_OF_STATUS = {
  completed: "turn.completed",
  failed: "turn.failed",
  reconciling: "turn.reconciling"
};
var IDLE_RECONCILING_BODY = "Stream idle; reconcile from committed state.";
function formatTurnEventFrame(event) {
  return formatEventFrame(event.kind, event.seq, turnEventPayload(event));
}
function terminalEventFromTurn(turn, cursor, eventId) {
  const kind = TERMINAL_KIND_OF_STATUS[turn.status];
  if (kind === void 0) {
    throw new Error(`Turn ${turn.turnId} is ${turn.status}, which is not terminal.`);
  }
  const event = {
    eventId,
    tenantId: turn.tenantId,
    turnId: turn.turnId,
    channelId: turn.channelId,
    seq: Math.max(cursor, turn.nextEventSeq - 1),
    kind
  };
  if (kind === "turn.completed" && turn.messageSeq !== null) {
    event.messageSeq = turn.messageSeq;
  }
  if (kind !== "turn.completed" && turn.terminalReason !== null) {
    event.body = turn.terminalReason;
  }
  return event;
}
async function streamTurnHandler(c, deps) {
  const turn = await readableTurn(c, deps);
  if (turn instanceof Response) return turn;
  let cursor;
  try {
    cursor = cursorFromLastEventId(c.req.header("Last-Event-ID"));
  } catch (error) {
    if (error instanceof InvalidLastEventIdError) return c.json({ detail: error.message }, 400);
    throw error;
  }
  const timing = deps.streamTiming;
  const clock = deps.streamClock;
  const turnWasTerminalOnOpen = TERMINAL_KIND_OF_STATUS[turn.status] !== void 0;
  return streamSSE(c, async (stream) => {
    deps.openStreams.opened();
    const stopped = new AbortController();
    stream.onAbort(() => stopped.abort());
    const writeFrame = async (frame) => {
      const written = await writeFrameUnlessStalled(stream, frame, timing.writeStallMilliseconds, clock);
      if (!written) stopped.abort();
      return written;
    };
    try {
      const openedAt = clock.now();
      let lastEventAt = openedAt;
      let nextHeartbeatAt = openedAt + timing.heartbeatMilliseconds;
      let pollMilliseconds = timing.minimumPollMilliseconds;
      while (!stopped.signal.aborted) {
        const now = clock.now();
        if (now - openedAt >= timing.maximumLifetimeMilliseconds) return;
        if (now - lastEventAt >= timing.idleTimeoutMilliseconds) {
          const current = await getTurn(deps.turns, turn.tenantId, turn.turnId);
          if (current.waitingFor !== null) {
            lastEventAt = now;
          } else {
            const reconciling = {
              eventId: deps.turns.ids.next(),
              tenantId: turn.tenantId,
              turnId: turn.turnId,
              channelId: turn.channelId,
              seq: cursor,
              kind: "turn.reconciling",
              body: IDLE_RECONCILING_BODY
            };
            await writeFrame(formatTurnEventFrame(reconciling));
            return;
          }
        }
        if (now >= nextHeartbeatAt) {
          if (!await writeFrame(HEARTBEAT_FRAME)) return;
          nextHeartbeatAt = now + timing.heartbeatMilliseconds;
        }
        const events = await listTurnEvents(deps.turns, turn.tenantId, turn.turnId, cursor);
        if (events.length === 0) {
          if (turnWasTerminalOnOpen) {
            const finished = await getTurn(deps.turns, turn.tenantId, turn.turnId);
            await writeFrame(formatTurnEventFrame(terminalEventFromTurn(finished, cursor, deps.turns.ids.next())));
            return;
          }
          await clock.sleep(pollMilliseconds, stopped.signal, "poll");
          pollMilliseconds = Math.min(pollMilliseconds * 2, timing.maximumPollMilliseconds);
          continue;
        }
        pollMilliseconds = timing.minimumPollMilliseconds;
        lastEventAt = clock.now();
        for (const event of events) {
          if (!await writeFrame(formatTurnEventFrame(event))) return;
          cursor = event.seq;
          if (TERMINAL_KINDS.has(event.kind)) return;
        }
      }
    } finally {
      deps.openStreams.closed();
    }
  });
}

// conversation/src/http/embedded-chat-app.ts
function createEmbeddedChatApp(deps) {
  const app = new Hono();
  const principalDependencies = {
    store: deps.messages.store,
    verifier: null,
    membershipCache: createUserMembershipCache(deps.clock),
    integrationTest: null,
    resolveHostPrincipal: deps.resolvePrincipal
  };
  const messageRoutes = {
    ...principalDependencies,
    messages: deps.messages,
    tenantIdForPrincipal: (principal) => principal.tenantId
  };
  const turnRoutes = {
    ...principalDependencies,
    turns: deps.turns,
    tenantIdForPrincipal: (principal) => principal.tenantId
  };
  app.onError((error, context) => {
    if (error instanceof DomainError) return context.json({ detail: error.message }, statusFor(error));
    if (error instanceof PrincipalHttpError) return context.json({ detail: error.detail }, error.status);
    throw error;
  });
  app.post("/channels/:channel_id/messages", (context) => postChannelMessageHandler(context, messageRoutes));
  app.post("/private-channel", async (context) => {
    if (deps.privateConversation === void 0) return context.json({ detail: "private conversation is unavailable" }, 503);
    const principal = await deps.resolvePrincipal(context.req.raw);
    if (principal === null) return context.json({ detail: "authentication required" }, 401);
    if (principal.kind !== "user" || principal.userId === null || !principal.userId.trim() || !principal.tenantId.trim()) {
      return context.json({ detail: "a verified user principal is required" }, 403);
    }
    await deps.privateConversation.ensureAssistant?.(principal.tenantId);
    const channel = await createChannel(
      principal.tenantId,
      principal.userId,
      [deps.privateConversation.assistantBotId],
      { kind: "direct" },
      { store: deps.messages.store, ids: deps.messages.ids }
    );
    return context.json(channelPayload(channel), 200);
  });
  app.get("/channels/:channel_id/messages", (context) => listChannelMessagesHandler(context, messageRoutes));
  app.get("/turns/:turn_id/events", (context) => listTurnEventsHandler(context, turnRoutes));
  app.get("/turns/:turn_id/stream", (context) => streamTurnHandler(context, {
    ...turnRoutes,
    streamTiming: deps.streamTiming ?? DEFAULT_STREAM_TIMING,
    streamClock: deps.streamClock ?? wallStreamClock,
    openStreams: deps.openStreams ?? new OpenStreamCounter()
  }));
  return app;
}
export {
  createEmbeddedChatApp
};
