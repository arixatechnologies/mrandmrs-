import type { ActiveMembership } from '@/lib/membership-policy';
import { displayDate } from '@/lib/date-display';

export function MembershipPricingNotice({memberships}:{memberships:readonly ActiveMembership[]}) {
  return <div className="membership-pricing-notice" role="status"><strong>{memberships.length?'Active membership':'Membership purchase'}</strong><span>{memberships.map(member=>`${member.name} · Valid until ${displayDate(member.expiresOn)}`).join(' / ')||'Memberships are sold at their listed price.'}</span><small>No additional bill or item discounts.</small></div>;
}
