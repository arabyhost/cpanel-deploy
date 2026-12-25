import {defineBlueprint, defineDocumentFunction} from '@sanity/blueprints'

export default defineBlueprint({
  resources: [
    defineDocumentFunction({
      name: 'publish-site',
      event: {
        on: ['create', 'update', 'delete'],
        filter: '_type in ["page", "post", "author", "siteSettings"]',
        projection: '{"id": _id, "type": _type, "what": delta::operation()}',
      },
      env: {GITHUB_REPOSITORY: 'your-name/your-site', GITHUB_WORKFLOW_FILE: 'site.yml', GITHUB_BRANCH: 'main'},
    }),
  ],
})
