import { createMcpHandler } from "mcp-handler";
import { z } from "zod";
import { reviewGithubUrl, reviewLocalPath } from "@/lib/nit-client";

export const runtime = "nodejs";

const handler = createMcpHandler(
  (server) => {
    server.registerTool(
      "review_local_path",
      {
        title: "Review local path",
        description: "Zips a local directory and runs nit's AI code review agent against it. nit-agent must be running on the same machine as this MCP server.",
        inputSchema: {
          path: z.string().describe("Absolute path to the directory to review"),
          modelMode: z.enum(["thinking", "fast"]).optional().describe("thinking uses the larger model for deeper review, fast uses the smaller model. Defaults to thinking.")
        }
      },
      async ({ path, modelMode }) => {
        const review = await reviewLocalPath(path, modelMode ?? "thinking");
        return {
          content: [{ type: "text", text: review || "No review output returned." }]
        };
      }
    );

    server.registerTool(
      "review_github",
      {
        title: "Review GitHub URL",
        description: "Runs nit's AI code review agent against a GitHub pull request, commit, or file URL.",
        inputSchema: {
          url: z.string().describe("GitHub PR, commit, or file URL to review"),
          token: z.string().optional().describe("GitHub personal access token, needed for private repos")
        }
      },
      async ({ url, token }) => {
        const review = await reviewGithubUrl(url, token);
        return {
          content: [{ type: "text", text: review || "No review output returned." }]
        };
      }
    );
  },
  {},
  {
    basePath: "/api",
    maxDuration: 300,
    verboseLogs: true
  }
);

export { handler as GET, handler as POST };