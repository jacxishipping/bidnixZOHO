import { AdminOperationsController } from './admin-operations.controller';

function createController() {
  const operationsService = {
    listFailedJobs: jest.fn().mockResolvedValue({ data: [], total: 0 }),
    retrySyncJob: jest.fn().mockResolvedValue({ retried: true }),
    listAuctionAccountHealth: jest.fn().mockResolvedValue([]),
    getSecurityPosture: jest.fn().mockResolvedValue({ score: 90 }),
  };
  const infrastructureService = {
    getOverview: jest.fn().mockResolvedValue({ services: [] }),
  };
  const browserlessCapacityService = {
    getPressureSnapshot: jest.fn().mockResolvedValue({ active: 2, limit: 10 }),
  };

  return {
    controller: new AdminOperationsController(
      operationsService as never,
      infrastructureService as never,
      browserlessCapacityService as never,
    ),
    operationsService,
    infrastructureService,
    browserlessCapacityService,
  };
}

const req = { user: { id: 'admin-1', email: 'admin@bidnix.test', role: 'admin' } };

describe('AdminOperationsController', () => {
  it('lists failed jobs with the query', async () => {
    const { controller, operationsService } = createController();
    const query = { queue: 'copart-sync', limit: 50 };

    await controller.listFailedJobs(query as any);

    expect(operationsService.listFailedJobs).toHaveBeenCalledWith(query);
  });

  it('retries a sync job by id', async () => {
    const { controller, operationsService } = createController();

    const result = await controller.retrySyncJob('job-1');

    expect(operationsService.retrySyncJob).toHaveBeenCalledWith('job-1');
    expect(result).toEqual({ retried: true });
  });

  it('lists auction account health for the admin', async () => {
    const { controller, operationsService } = createController();
    const query = { status: 'DEGRADED' };

    await controller.listAuctionAccountHealth(query as any, req as any);

    expect(operationsService.listAuctionAccountHealth).toHaveBeenCalledWith(query, req.user);
  });

  it('returns the infrastructure overview', async () => {
    const { controller, infrastructureService } = createController();

    const result = await controller.getInfrastructureOverview();

    expect(infrastructureService.getOverview).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ services: [] });
  });

  it('returns the browserless pressure snapshot', async () => {
    const { controller, browserlessCapacityService } = createController();

    const result = await controller.getBrowserlessPressure();

    expect(browserlessCapacityService.getPressureSnapshot).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ active: 2, limit: 10 });
  });

  it('returns the security posture report', async () => {
    const { controller, operationsService } = createController();

    const result = await controller.getSecurityPosture();

    expect(operationsService.getSecurityPosture).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ score: 90 });
  });
});
