import { McpController } from './mcp.controller';

function createController() {
  const mcpService = {
    getServerInfo: jest.fn().mockResolvedValue({ name: 'bidnix-mcp' }),
    handleRpc: jest.fn(),
  };
  const res = {
    status: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis(),
    send: jest.fn().mockReturnThis(),
  };

  return { controller: new McpController(mcpService as never), mcpService, res };
}

const req = { user: { id: 'actor-1', email: 'broker@bidnix.test', role: 'broker' } };

describe('McpController', () => {
  it('returns server metadata scoped to the actor', async () => {
    const { controller, mcpService } = createController();

    const result = await controller.getMetadata(req as any);

    expect(mcpService.getServerInfo).toHaveBeenCalledWith(req.user);
    expect(result).toEqual({ name: 'bidnix-mcp' });
  });

  it('answers a JSON-RPC request with 200', async () => {
    const { controller, mcpService, res } = createController();
    const body = { jsonrpc: '2.0' as const, id: 1, method: 'tools/list' };
    const response = { jsonrpc: '2.0', id: 1, result: { tools: [] } };
    mcpService.handleRpc.mockResolvedValue(response);

    await controller.handleRpc(req as any, body as any, res as any);

    expect(mcpService.handleRpc).toHaveBeenCalledWith(body, req.user);
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith(response);
  });

  it('acknowledges notifications with an empty 202', async () => {
    const { controller, mcpService, res } = createController();
    const body = { jsonrpc: '2.0' as const, method: 'notifications/initialized' };
    mcpService.handleRpc.mockResolvedValue(null);

    await controller.handleRpc(req as any, body as any, res as any);

    expect(res.status).toHaveBeenCalledWith(202);
    expect(res.send).toHaveBeenCalledTimes(1);
    expect(res.json).not.toHaveBeenCalled();
  });
});
