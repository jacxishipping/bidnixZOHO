import { AnalyticsController } from './analytics.controller';

function createController() {
  const analyticsService = {
    getDashboard: jest.fn().mockResolvedValue({ totals: {} }),
    getBrokerGrantOverview: jest.fn().mockResolvedValue({ brokers: [] }),
  };

  return { controller: new AnalyticsController(analyticsService as never), analyticsService };
}

const req = { user: { id: 'actor-1', email: 'broker@bidnix.test', role: 'broker' } };

describe('AnalyticsController', () => {
  it('returns the dashboard for the actor', async () => {
    const { controller, analyticsService } = createController();

    const result = await controller.dashboard(req as any);

    expect(analyticsService.getDashboard).toHaveBeenCalledWith(req.user);
    expect(result).toEqual({ totals: {} });
  });

  it('returns the broker grant overview for the actor', async () => {
    const { controller, analyticsService } = createController();

    await controller.brokerOverview(req as any);

    expect(analyticsService.getBrokerGrantOverview).toHaveBeenCalledWith(req.user);
  });
});
