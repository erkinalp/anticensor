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
import { ApplicationCommandCreateSchema } from "@spacebar/schemas";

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

        const command = await ApplicationCommand.findOne({
            where: { application_id: req.params.application_id as string, id: req.params.command_id as string, guild_id: req.params.guild_id as string },
        });

        if (!command) {
            res.status(404).send({ code: 404, message: "Unknown application command" });
            return;
        }

        res.send(command.toApplicationCommandResponse(req.user.settings?.locale));
    },
);

router.patch(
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

        const commandKey: FindOptionsWhere<ApplicationCommand> = {
            application_id: req.params.application_id as string,
            guild_id: req.params.guild_id as string,
            id: req.params.command_id as string,
            name: body.name.trim(),
        };

        const commandExists = await ApplicationCommand.exists({ where: commandKey });

        if (!commandExists) {
            res.status(404).send({ code: 404, message: "Unknown application command" });
            return;
        }

        await ApplicationCommand.update(commandKey, commandForDb);
        const resultingCommand = await ApplicationCommand.findOneOrFail({ where: commandKey });

        res.send(resultingCommand.toApplicationCommandResponse());
    },
);

router.delete(
    "/",
    route({
        responses: {
            204: {},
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

        const commandExists = await ApplicationCommand.exists({
            where: { application_id: req.params.application_id as string, guild_id: req.params.guild_id as string, id: req.params.command_id as string },
        });

        if (!commandExists) {
            res.status(404).send({ code: 404, message: "Unknown application command" });
            return;
        }

        await ApplicationCommand.delete({ application_id: req.params.application_id as string, guild_id: req.params.guild_id as string, id: req.params.command_id as string });
        res.sendStatus(204);
    },
);

export default router;
