import { NotificationsController } from './notifications.controller';

const NOTIFICATION_ID = '7e6d5c4b-3a2f-4e1d-8c9b-0a1b2c3d4e5f';

function createController() {
  const service = {
    savePushToken: jest.fn().mockResolvedValue({ saved: true }),
    findAllForUser: jest.fn().mockResolvedValue({ data: [], total: 0 }),
    getPreferences: jest.fn().mockResolvedValue({ email: true }),
    updatePreferences: jest.fn().mockResolvedValue({ email: false }),
    markRead: jest.fn().mockResolvedValue({ id: NOTIFICATION_ID, readAt: 'now' }),
    markAllRead: jest.fn().mockResolvedValue({ count: 3 }),
  };

  return { controller: new NotificationsController(service as never), service };
}

const req = { user: { id: 'actor-1', email: 'broker@bidnix.test', role: 'broker' } };

describe('NotificationsController', () => {
  it('saves a push token for the actor', async () => {
    const { controller, service } = createController();
    const dto = { token: 'ExponentPushToken[abc]', platform: 'ios' };

    await controller.savePushToken(req as any, dto as any);

    expect(service.savePushToken).toHaveBeenCalledWith('actor-1', dto);
  });

  it('lists notifications for the actor with the query', async () => {
    const { controller, service } = createController();
    const query = { unreadOnly: true, limit: 20 };

    await controller.findAll(req as any, query as any);

    expect(service.findAllForUser).toHaveBeenCalledWith('actor-1', query);
  });

  it('loads the actor preferences', async () => {
    const { controller, service } = createController();

    const result = await controller.preferences(req as any);

    expect(service.getPreferences).toHaveBeenCalledWith('actor-1');
    expect(result).toEqual({ email: true });
  });

  it('updates the actor preferences', async () => {
    const { controller, service } = createController();
    const dto = { email: false };

    await controller.updatePreferences(req as any, dto as any);

    expect(service.updatePreferences).toHaveBeenCalledWith('actor-1', dto);
  });

  it('marks a single notification read for the actor', async () => {
    const { controller, service } = createController();

    await controller.markRead(req as any, NOTIFICATION_ID);

    expect(service.markRead).toHaveBeenCalledWith('actor-1', NOTIFICATION_ID);
  });

  it('marks every notification read for the actor', async () => {
    const { controller, service } = createController();

    const result = await controller.markAllRead(req as any);

    expect(service.markAllRead).toHaveBeenCalledWith('actor-1');
    expect(result).toEqual({ count: 3 });
  });
});
