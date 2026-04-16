import { SetMetadata } from '@nestjs/common';

import { AccessAction, AccessResource } from '../access/access-resource.enum';

export const ACCESS_CONTROL_KEY = 'access_control';

export interface AccessControlMetadata {
  resource: AccessResource;
  action: AccessAction;
}

export const AccessControl = (resource: AccessResource, action: AccessAction) =>
  SetMetadata(ACCESS_CONTROL_KEY, { resource, action } satisfies AccessControlMetadata);
