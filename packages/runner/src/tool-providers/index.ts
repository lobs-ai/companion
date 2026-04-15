/**
 * @agentic/runner — tool-providers barrel.
 *
 * Pluggable sources of tools, used to assemble a `ToolRegistry`.
 */

export type {
  ToolProvider,
  ProviderToolEntry,
  ProviderState,
  ToolExecutionContext,
} from "./types.js";

export { BuiltinProvider } from "./builtin-provider.js";
export type { BuiltinToolEntry } from "./builtin-provider.js";

export { McpProvider } from "./mcp-provider.js";
export type { McpProviderOptions } from "./mcp-provider.js";

export {
  McpClient,
  StdioTransport,
  SseTransport,
} from "./mcp-client.js";
export type {
  Transport,
  McpTool,
  McpCallResult,
  McpClientOptions,
  JsonRpcMessage,
  JsonRpcRequest,
  JsonRpcNotification,
  JsonRpcSuccess,
  JsonRpcError,
} from "./mcp-client.js";

export {
  loadMcpConfig,
  expandPlaceholders,
  expandServerConfig,
  sanitizeNamePart,
  namespacedToolName,
  parseNamespacedToolName,
} from "./config.js";
export type {
  McpConfigFile,
  McpServerConfig,
  McpStdioServerConfig,
  McpSseServerConfig,
  LoadedMcpConfig,
  LoadMcpConfigOptions,
} from "./config.js";

export { createToolRegistry } from "./registry.js";
export type { ToolRegistry, CreateToolRegistryOptions } from "./registry.js";
