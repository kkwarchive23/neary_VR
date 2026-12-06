import assert from 'node:assert/strict';
// Explicitly pass the new local gate in focused browser regressions. This
// helper neither opens a browser nor connects to an AI service on its own.
export async function acceptMeetupConsent({evaluate,until}){
 const visible='.meetup-consent-overlay:not([hidden])';
 await until(`Boolean(document.querySelector('${visible}'))`,'personal pre-meetup rules',10000);
 assert.equal(await evaluate(`document.querySelector('${visible} .entry-card').dataset.figmaNode`),'462:57');
 await evaluate(`document.querySelector('${visible} [data-consent-action="agree"]').click();true`);
 await until(`!document.querySelector('${visible}')`,'personal consent closes',10000);
}
