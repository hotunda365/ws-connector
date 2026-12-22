// Deploy ws-connector to Cloudflare, stamping the Worker version tag with the
// current git short SHA so the Settings page can show which commit is live.
import { execSync } from 'node:child_process';

const sha = execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim();
console.log(`Deploying ws-connector @ commit ${sha}`);

execSync(`npx wrangler deploy --containers-rollout=none --tag ${sha}`, { stdio: 'inherit' });
