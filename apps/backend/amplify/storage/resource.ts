import { defineStorage } from '@aws-amplify/backend'

/**
 * S3 storage separating private verification proof from public-approved shelter/NGO media.
 * Verification documents stay restricted to the uploading identity and approved Coordinator reviewers.
 */
export const storage = defineStorage({
  name: 'raahatMedia',
  access: allow => ({
    'verification-docs/{entity_id}/*': [
      allow.entity('identity').to(['read', 'write', 'delete']),
      allow.groups(['Coordinator']).to(['read']),
    ],
    'public-media/*': [
      allow.guest.to(['read']),
      allow.authenticated.to(['read']),
      allow.groups(['Coordinator', 'ShelterManager', 'ShelterManagerB']).to(['read', 'write', 'delete']),
    ],
  }),
})
