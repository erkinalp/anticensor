import { existsSync } from "fs";
import fs from "fs/promises";
import { default as push } from "web-push";
let cachedKeypair: undefined | { publicKey: string; privateKey: string } = undefined;
let lastFsCheck: number = 0;
export async function loadOrGenerateVapidKeypair() {
    console.log(push.generateVAPIDKeys);
    if (cachedKeypair) {
        // check for file deletion every minute
        if (Date.now() - lastFsCheck > 60000) {
            if (!existsSync("vapid.key") || !existsSync("vapid.key.pub")) {
                console.log("[VAPID] Keypair files disappeared... Saving them again.");
                await Promise.all([fs.writeFile("vapid.key", cachedKeypair.privateKey), fs.writeFile("vapid.key.pub", cachedKeypair.publicKey)]);
            }
            lastFsCheck = Date.now();
        }

        return cachedKeypair;
    }

    if (existsSync("vapid.key") && existsSync("vapid.key.pub")) {
        const [privateKey, publicKey] = await Promise.all([fs.readFile("vapid.key", { encoding: "utf8" }), fs.readFile("vapid.key.pub", { encoding: "utf8" })]);

        cachedKeypair = { privateKey, publicKey };
        return cachedKeypair;
    } else {
        cachedKeypair = push.generateVAPIDKeys();

        await Promise.all([fs.writeFile("vapid.key", cachedKeypair.privateKey), fs.writeFile("vapid.key.pub", cachedKeypair.publicKey)]);
        return cachedKeypair;
    }
}
