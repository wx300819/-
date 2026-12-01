import { Router } from 'express';
import { adminRouter } from './modules/admin/admin.routes';
import { authRouter } from './modules/auth/auth.routes';
import { campusesRouter } from './modules/campuses/campuses.routes';
import { catsRouter } from './modules/cats/cats.routes';
import { commentsRouter } from './modules/comments/comments.routes';
import { configRouter } from './modules/config/config.routes';
import { healthRouter } from './modules/health/health.routes';
import { interactionsRouter } from './modules/interactions/interactions.routes';
import { meRouter } from './modules/me/me.routes';
import { mediaRouter } from './modules/media/media.routes';
import { notificationsRouter } from './modules/notifications/notifications.routes';
import { reportsRouter } from './modules/reports/reports.routes';
import { shortLinksRouter } from './modules/short-links/short-links.routes';
import { sightingsRouter } from './modules/sightings/sightings.routes';
import { usersRouter } from './modules/users/users.routes';

/** /api/v1 下的全部路由（后续模块按同样方式挂载） */
export const apiRouter = Router();

apiRouter.use(healthRouter); // GET /health
apiRouter.use(configRouter); // GET /config
apiRouter.use('/auth', authRouter);
apiRouter.use('/users', usersRouter);
apiRouter.use(campusesRouter); // GET /campuses、/campuses/nearest
apiRouter.use(meRouter); // GET /me/cats、/me/follows
apiRouter.use(catsRouter); // GET /cats、/cats/map、/cats/:id、POST /cats、PATCH /cats/:id
apiRouter.use(sightingsRouter); // PATCH/DELETE /sightings/:id
apiRouter.use(mediaRouter); // POST /media
// 互动挂在 /cats/:id 下，放在 catsRouter 之后不会互相遮挡（路径段不同）
apiRouter.use(interactionsRouter); // POST /cats/:id/like、/follow、/checkin
apiRouter.use(commentsRouter); // GET/POST /cats|sightings/:id/comments、DELETE /comments/:id
apiRouter.use(reportsRouter); // POST /reports
apiRouter.use(shortLinksRouter); // POST /short-links、GET /short-links/:code
apiRouter.use(notificationsRouter); // GET /notifications、POST /notifications/:id/read、/read-all
apiRouter.use(adminRouter); // /admin/reviews/*、/admin/users、/admin/stats、/admin/reports
