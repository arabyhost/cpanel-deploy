import {defineConfig} from 'sanity'
import {structureTool} from 'sanity/structure'

export default defineConfig({
  projectId: 'abcd1234',
  dataset: 'production',
  title: 'Test',
  plugins: [structureTool()],
  schema: {types: [{name: 'post', type: 'document', title: 'Post', fields: [{name: 'title', type: 'string'}]}]},
})
