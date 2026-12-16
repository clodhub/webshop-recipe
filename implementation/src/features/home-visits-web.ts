// Home visit rules for the booking page in the browser (the home-visits slot's web entry): the same checks the server makes.
import { distanceKm } from '../../components/home-visits/web/index.ts';
import { eligibility, quote } from './home-visit-policy.ts';

export const homeVisitsWebOffered = true;

export { distanceKm, eligibility, quote };
