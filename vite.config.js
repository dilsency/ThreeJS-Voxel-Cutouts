import { defineConfig } from 'vite'

// Adjust `base` to match your GitHub Pages repo path ("/REPO_NAME/") if this is ever published.
export default defineConfig({
  base: '/ThreeJS-Voxel-Channels/',
  assetsInclude: ['**/*.frag', '**/*.vert']
})
