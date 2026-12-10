/*
	Spacebar: A FOSS re-implementation and extension of the Discord.com backend.
	Copyright (C) 2023 Spacebar and Spacebar Contributors
	
	This program is free software: you can redistribute it and/or modify
	it under the terms of the GNU Affero General Public License as published
	by the Free Software Foundation, either version 3 of the License, or
	(at your option) any later version.
	
	This program is distributed in the hope that it will be useful,
	but WITHOUT ANY WARRANTY; without even the implied warranty of
	MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
	GNU Affero General Public License for more details.
	
	You should have received a copy of the GNU Affero General Public License
	along with this program.  If not, see <https://www.gnu.org/licenses/>.
*/

import { Request, Response, Router } from "express";
import { FindOptionsWhere, In } from "typeorm";
import { route } from "@spacebar/api/middlewares";
import { Application, ApplicationCommand, Guild, Member } from "@spacebar/database";
import { Snowflake, checkCommand } from "@spacebar/util";
import { ApplicationCommandCreateSchema, ApplicationCommandListResponse } from "@spacebar/schemas";

const router = Router({ mergeParams: true });

router.get(
    "/",
    route({
        responses: {
            200: {
                body: "ApplicationCommandResponse",
            },
        },
    }),
    async (req: Request, res: Response) => {
        const applicationExists = await Application.exists({ where: { id: req.params.application_id as string } });

        if (!applicationExists) {
            res.status(404).send({ code: 404, message: "Unknown application" });
            return;
        }

        const guildExists = await Guild.exists({ where: { id: req.params.guild_id as string } });

        if (!guildExists) {
            res.status(404).send({ code: 404, message: "Unknown Server" });
            return;
        }

        if (!(await Member.exists({ where: { id: req.params.application_id as string, guild_id: req.params.guild_id as string } }))) {
            res.status(401).send({ code: 401, message: "Missing Access" });
            return;
        }

        const command = await ApplicationCommand.find({ where: { application_id: req.params.application_id as string, guild_id: req.params.guild_id as string } });
        res.send(command);
    },
);

router.post(
    "/",
    route({
        requestBody: "ApplicationCommandCreateSchema",
        responses: {
            200: {
                body: "ApplicationCommandResponse",
            },
        },
    }),
    async (req: Request, res: Response) => {
        const applicationExists = await Application.exists({ where: { id: req.params.application_id as string } });

        if (!applicationExists) {
            res.status(404).send({ code: 404, message: "Unknown application" });
            return;
        }

        const guildExists = await Guild.exists({ where: { id: req.params.guild_id as string } });

        if (!guildExists) {
            res.status(404).send({ code: 404, message: "Unknown Server" });
            return;
        }

        if (!(await Member.exists({ where: { id: req.params.application_id as string, guild_id: req.params.guild_id as string } }))) {
            res.status(401).send({ code: 401, message: "Missing Access" });
            return;
        }

        const body = req.body as ApplicationCommandCreateSchema;

        const commandForDb = {
            ...checkCommand(body, req.params.application_id as string),
            guild_id: req.params.guild_id as string,
        };

        const commandExists = await ApplicationCommand.exists({
            where: { application_id: req.params.application_id as string, guild_id: req.params.guild_id as string, name: body.name.trim() },
        });

        if (commandExists) {
            await ApplicationCommand.update({ application_id: req.params.application_id as string, guild_id: req.params.guild_id as string, name: body.name.trim() }, commandForDb);
        } else {
            commandForDb.id = Snowflake.generate(); // Have to be done that way so the id doesn't change
            await ApplicationCommand.save({
                ...commandForDb,
                application_id: req.params.application_id as string,
            });
        }

        res.send(body);
    },
);

router.put(
    "/",
    route({
        requestBody: "BulkApplicationCommandCreateSchema",
        responses: {
            200: {
                body: "ApplicationCommandListResponse",
            },
        },
    }),
    async (req: Request, res: Response) => {
        const applicationExists = await Application.exists({ where: { id: req.params.application_id as string } });

        if (!applicationExists) {
            res.status(404).send({ code: 404, message: "Unknown application" });
            return;
        }

        const guildExists = await Guild.exists({ where: { id: req.params.guild_id as string } });

        if (!guildExists) {
            res.status(404).send({ code: 404, message: "Unknown Server" });
            return;
        }

        if (!(await Member.exists({ where: { id: req.params.application_id as string, guild_id: req.params.guild_id as string } }))) {
            res.status(401).send({ code: 401, message: "Missing Access" });
            return;
        }

        const body = req.body as ApplicationCommandCreateSchema[];

        // Remove commands not present in array
        const applicationCommands = await ApplicationCommand.find({ where: { application_id: req.params.application_id as string, guild_id: req.params.guild_id as string } });

        const commandNamesInArray = body.map((c) => c.name);
        const commandsNotInArray = applicationCommands.filter((c) => !commandNamesInArray.includes(c.name));

        if (commandsNotInArray.length) {
            await ApplicationCommand.delete({
                application_id: req.params.application_id as string,
                guild_id: req.params.guild_id as string,
                id: In(commandsNotInArray.map(({ id }) => id)),
            });
        }
        const resultingCommands: ApplicationCommand[] = [];

        for (const command of body) {
            const commandForDb = {
                ...checkCommand(command, req.params.application_id as string),
                guild_id: req.params.guild_id as string,
            };

            const commandKey: FindOptionsWhere<ApplicationCommand> = {
                application_id: req.params.application_id as string,
                guild_id: req.params.guild_id as string,
                name: command.name,
            };

            const commandExists = await ApplicationCommand.exists({ where: commandKey });

            if (commandExists) {
                await ApplicationCommand.update(commandKey, commandForDb);
            } else {
                commandForDb.id = Snowflake.generate(); // Have to be done that way so the id doesn't change
                await ApplicationCommand.save({
                    ...commandForDb,
                    application_id: req.params.application_id as string,
                });
            }

            const resultingCommand = await ApplicationCommand.findOneOrFail({ where: commandKey });
            resultingCommands.push(resultingCommand);
        }

        res.send(resultingCommands.map((c) => c.toApplicationCommandResponse()) satisfies ApplicationCommandListResponse);
    },
);

export default router;
