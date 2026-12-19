import { createFileRoute } from '@tanstack/react-router';
import { AccountForm } from '@/components/account-form';
import { pageMeta } from '@/lib/seo';
export const Route = createFileRoute('/reset')({ head: () => ({ meta: pageMeta('Password Recovery | My Data Link GH', 'Secure account access for your Ghanaian data marketplace.') }), component: () => <AccountForm mode="forgot" /> });
