import {
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import type { Probe } from '#prisma/client';
import { bearerToken } from '../admin/admin-auth';
import { ProbesService } from './probes.service';

type ProbeRequest = Request & { probe?: Probe };

@Injectable()
export class ProbeAuthGuard implements CanActivate {
  constructor(private readonly probes: ProbesService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<ProbeRequest>();
    const token = bearerToken(request.headers.authorization);
    const probe = token && (await this.probes.authenticate(token));
    if (!probe) throw new UnauthorizedException();
    request.probe = probe;
    return true;
  }
}

/** La sonda dueña del token. Solo tiene sentido detras de ProbeAuthGuard. */
export const CurrentProbe = createParamDecorator(
  (_data: unknown, context: ExecutionContext) =>
    context.switchToHttp().getRequest<ProbeRequest>().probe,
);
