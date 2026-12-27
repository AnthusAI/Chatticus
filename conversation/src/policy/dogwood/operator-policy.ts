/**
 * The operator policy: the rules Chatticus itself imposes on every agent tool call, in Dogwood's language. Authors of
 * future procedures cannot see, change or replace it. Every rule carries an `@id` so a denial can name the rule that
 * fired, and the first rule permits everything so that the forbids below are the only things that stop a call.
 */
export const PLATFORM_OPERATOR_POLICY_SOURCE = `
@id("allow_unless_forbidden")
permit(principal, action, resource);

@id("members_cannot_purchase")
forbid(principal, action == Tactus::Action::"tool.purchase", resource)
when { context.operator.role != "owner" };

@id("cap_sends_per_hour")
forbid(principal, action == Tactus::Action::"tool.send", resource)
when temporal {
    (count for (t: Timepoint). where (
        formerly within 1h (Tactus::Action::"tool.send"::request{ input.recipient: * } && tp(t))
    )) > 10
};

@id("cap_purchases_per_hour")
forbid(principal, action == Tactus::Action::"tool.purchase", resource)
when temporal {
    (count for (t: Timepoint). where (
        formerly within 1h (Tactus::Action::"tool.purchase"::request{ input.item: * } && tp(t))
    )) > 3
};

@id("outsiders_cannot_run_terminal")
forbid(principal, action == Tactus::Action::"tool.run_terminal", resource)
when { context.operator.role != "owner" && context.operator.role != "member" };

@id("cap_terminal_commands_per_hour")
forbid(principal, action == Tactus::Action::"tool.run_terminal", resource)
when temporal {
    (count for (t: Timepoint). where (
        formerly within 1h (Tactus::Action::"tool.run_terminal"::request{ input.program: * } && tp(t))
    )) > 300
};

@id("outsiders_cannot_use_task_tool")
forbid(principal, action == Tactus::Action::"tool.task", resource)
when { context.operator.role != "owner" && context.operator.role != "member" && context.operator.role != "bot" };

@id("outsiders_cannot_use_board_tool")
forbid(principal, action == Tactus::Action::"tool.board", resource)
when { context.operator.role != "owner" && context.operator.role != "member" && context.operator.role != "bot" };

@id("cap_task_calls_per_hour")
forbid(principal, action == Tactus::Action::"tool.task", resource)
when temporal {
    (count for (t: Timepoint). where (
        formerly within 1h (Tactus::Action::"tool.task"::request{ input.action: * } && tp(t))
    )) > 200
};

@id("cap_board_calls_per_hour")
forbid(principal, action == Tactus::Action::"tool.board", resource)
when temporal {
    (count for (t: Timepoint). where (
        formerly within 1h (Tactus::Action::"tool.board"::request{ input.action: * } && tp(t))
    )) > 200
};

@id("cap_browses_per_hour")
forbid(principal, action == Tactus::Action::"tool.browse", resource)
when temporal {
    (count for (t: Timepoint). where (
        formerly within 1h (Tactus::Action::"tool.browse"::request{ input.url: * } && tp(t))
    )) > 60
};
`;

/** The rule ids of a policy source, in the order Dogwood indexes its rules. */
export function ruleIdentifiersOf(policySource: string): readonly string[] {
	return [...policySource.matchAll(/@id\("([^"]+)"\)/g)].map((match) => match[1] as string);
}
