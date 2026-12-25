import { createBackend } from '@backstage/backend-defaults';
import domainExpiry, { domainExpiryPlugin } from '..';

const backend = createBackend();
backend.add(domainExpiry);
backend.add(domainExpiryPlugin);
backend.add(import('..'));
