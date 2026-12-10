import { ProfileController } from './profile.controller';

function createController() {
  const profileService = {
    getCurrentProfile: jest.fn().mockResolvedValue({ id: 'profile-1' }),
    updateCurrentProfile: jest.fn().mockResolvedValue({ id: 'profile-1', firstName: 'Ada' }),
  };

  return { controller: new ProfileController(profileService as never), profileService };
}

const req = { user: { id: 'actor-1', email: 'broker@bidnix.test', role: 'broker' } };

describe('ProfileController', () => {
  it('loads the current profile for the actor', async () => {
    const { controller, profileService } = createController();

    const result = await controller.findCurrent(req as any);

    expect(profileService.getCurrentProfile).toHaveBeenCalledWith(req.user);
    expect(result).toEqual({ id: 'profile-1' });
  });

  it('updates the current profile for the actor', async () => {
    const { controller, profileService } = createController();
    const dto = { firstName: 'Ada' };

    await controller.updateCurrent(req as any, dto as any);

    expect(profileService.updateCurrentProfile).toHaveBeenCalledWith(req.user, dto);
  });
});
