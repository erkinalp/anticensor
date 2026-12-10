import { Config, FieldErrors, Snowflake } from "@spacebar/util";
import { ApplicationCommandCreateSchema } from "@spacebar/schemas";
import type { ApplicationCommand } from "@spacebar/database";

export function checkCommand(command: ApplicationCommandCreateSchema, appId: string): Partial<ApplicationCommand> {
    if (!command.type) {
        command.type = 1;
    }

    const maxNameLength = Config.get().limits.application.commandLimits.maxNameLength;
    if (command.name.trim().length < 1 || command.name.trim().length > maxNameLength) {
        throw FieldErrors({
            name: {
                code: "BASE_TYPE_BAD_LENGTH",
                message: `Must be between 1 and ${maxNameLength} in length.`,
            },
        });
    }

    const commandForDb: Partial<ApplicationCommand> = {
        application_id: appId,
        name: command.name.trim(),
        name_localizations: command.name_localizations,
        description: command.description?.trim() || "",
        description_localizations: command.description_localizations,
        default_member_permissions: command.default_member_permissions || null,
        contexts: command.contexts,
        dm_permission: command.dm_permission || true,
        global_popularity_rank: 1,
        handler: command.handler,
        integration_types: command.integration_types,
        nsfw: command.nsfw,
        options: command.options,
        type: command.type,
        version: Snowflake.generate(),
    };
    return commandForDb;
}
