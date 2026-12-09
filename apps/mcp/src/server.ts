import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { openDatabase } from "../../api/src/database.ts";
import { createServer } from "./tools.ts";

if (process.env.PORT_HOPPER_MCP_ALLOW_FICTIONAL_DATA !== "1") {
  console.error("MCP disabled. Set PORT_HOPPER_MCP_ALLOW_FICTIONAL_DATA=1 only for an authorized fictional database.");
  process.exitCode = 1;
} else {
  try {
    const db = openDatabase(true);
    try {
      const server = createServer(db);
      server.server.onclose = () => db.close();
      await server.connect(new StdioServerTransport());
    } catch (error) {
      db.close();
      throw error;
    }
  } catch {
    console.error("Unable to open the Port Hopper database. Run npm run db:init before starting MCP.");
    process.exitCode = 1;
  }
}
