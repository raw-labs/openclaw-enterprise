import {
  admitLoggingConfiguration,
  type ConfigurationValidationOptions,
  type LoggingLevel,
  type OpenClawConfigurationDocument,
} from "@openclaw-enterprise/contracts";
import { asRecord } from "@openclaw-enterprise/utils";
import {
  freezeConfigurationValues,
  refuseStoredConfigurationSettings,
  validateConfigurationSettings,
} from "./configuration-settings.ts";
import {
  requireFallbackProviders,
  resolveConfiguredHarnessId,
  type ModelPolicyAgent,
} from "./configured-harness.ts";
import { ConfigurationHarnessError, ScopeViolationError } from "./errors.ts";
import { admitGatewaySecurityDefaults } from "./gateway-security-defaults.ts";
import { validateModelProviderSettings } from "./model-provider-settings.ts";
import { requireDeployableRoster, withAgentIdentityName } from "./openclaw-roster.ts";

type Values = Readonly<OpenClawConfigurationDocument>;

export interface OpenClawSettings {
  readonly values: Values;
  readonly harnessId: string;
}

export function validateOpenClawDraft(
  values: Values,
  options?: ConfigurationValidationOptions,
  agent?: ModelPolicyAgent,
): void {
  validateModelProviderSettings(values, options);
  validateConfigurationSettings(values, options);
  requireDeployableRoster(values, options, agent);
}

export function readOpenClawSettings(values: Values, agent?: ModelPolicyAgent): OpenClawSettings {
  return { values, harnessId: resolveConfiguredHarnessId(values, agent) };
}

export function settingsForAgentSave(values: Values) {
  refuseStoredConfigurationSettings(values);
  let settings: OpenClawSettings;
  try {
    settings = readOpenClawSettings(values);
  } catch (error) {
    if (!(error instanceof ConfigurationHarnessError)) {
      throw error;
    }
    // Deployment reports an unsupported Harness. Save still names a fallback on another provider.
    requireFallbackProviders(values);
    return undefined;
  }
  const agents = asRecord(values.agents);
  const hasModel = [
    asRecord(agents?.defaults),
    ...Object.values(asRecord(agents?.entries) ?? {}),
  ].some((entry) => asRecord(entry)?.model !== undefined);
  return { ...settings, hasModel };
}

export function requireConfiguredHarness(values: Values, harnessId: string): OpenClawSettings {
  const settings = readOpenClawSettings(values);
  if (settings.harnessId !== harnessId) {
    throw new ScopeViolationError("A Sandbox Driver cannot change the selected Harness runtime.");
  }
  return settings;
}

// Validate the effective settings before adding the default display name
// so refusals refer to the roster the Configuration owner supplied.
export function prepareOpenClawSettings(
  values: Values,
  loggingLevel: LoggingLevel | undefined,
): {
  readonly values: Values;
  forRevision(name: string): Values;
} {
  const secured = admitGatewaySecurityDefaults(values);
  const effective = freezeConfigurationValues(
    loggingLevel === undefined ? secured : admitLoggingConfiguration(secured, loggingLevel),
  );
  return {
    values: effective,
    forRevision: (name) => freezeConfigurationValues(withAgentIdentityName(effective, name)),
  };
}
