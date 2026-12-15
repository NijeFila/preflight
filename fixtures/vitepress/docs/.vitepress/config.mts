import { defineConfig } from 'vitepress';

export default defineConfig({
  title: 'Widget guide',
  description: 'Everything about widgets',
  lang: 'en-US',
  themeConfig: {
    nav: [{ text: 'Guide', link: '/guide/getting-started' }],
  },
});
