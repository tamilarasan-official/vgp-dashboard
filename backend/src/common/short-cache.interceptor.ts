import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable, of, tap } from 'rxjs';

/** Read-only summary endpoints whose answer does not depend on who asks (access is still checked first). */
const CACHED = /^\/api\/(funsquare|petpooja|semnox|retail|zoho|greythr|gbp)\/summary(\?|$)/;
const TTL_MS = 30_000;
const MAX = 300;

/**
 * Keeps each summary answer for 30 seconds, so opening a page again, switching tabs or several
 * people looking at the same period do not repeat the same heavy queries. Data syncs every 15+
 * minutes, so 30 seconds never hides anything new for long. Runs after the guards.
 */
@Injectable()
export class ShortCacheInterceptor implements NestInterceptor {
  private readonly store = new Map<string, { at: number; body: unknown }>();

  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = ctx.switchToHttp().getRequest<{ method: string; originalUrl: string }>();
    if (req.method !== 'GET' || !CACHED.test(req.originalUrl)) return next.handle();
    const key = req.originalUrl;
    const hit = this.store.get(key);
    if (hit && Date.now() - hit.at < TTL_MS) return of(hit.body);
    return next.handle().pipe(
      tap((body) => {
        if (this.store.size >= MAX) {
          const now = Date.now();
          for (const [k, v] of this.store) if (now - v.at >= TTL_MS) this.store.delete(k);
          if (this.store.size >= MAX) this.store.delete(this.store.keys().next().value as string);
        }
        this.store.set(key, { at: Date.now(), body });
      }),
    );
  }
}
