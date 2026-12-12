import { build } from 'esbuild';

// The shared package ships TypeScript sources, so it is bundled. Everything else stays in node_modules.
await build({
  entryPoints: ['src/main.ts'],
  outfile: 'dist/main.js',
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  sourcemap: true,
  plugins: [
    {
      name: 'external-packages',
      setup(b) {
        b.onResolve({ filter: /^[^./]/ }, ({ path, kind }) =>
          kind === 'entry-point' || path.startsWith('@worknest/') || /^[A-Za-z]:/.test(path)
            ? undefined
            : { path, external: true },
        );
      },
    },
  ],
});
