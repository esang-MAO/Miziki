// The record page on screens other than an ordinary phone: short ones, an
// upright iPad, a computer. The layout is CSS plus a class, so its shape is
// checked in the source.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = rel => readFileSync(new URL('../../' + rel, import.meta.url), 'utf8');
const css = src('src/styles/11-gatefold.css');
const view = src('src/gatefold/view.js');

test('short screens: one back button, and room for the options button beside Inside', () => {
  assert.match(view, /classList\.toggle\('gf-short', mode === 'short'\)/);
  assert.match(css, /\.gatefold\.gf-short #gfBack[^{]*\{display:none\}/);
  assert.match(css, /\.gf-flat-head\{padding-right:60px\}/);
});

test('the open spread and what sits under it are centred at every wide width', () => {
  const outsideMedia = css.replace(/@media[^{]*\{(?:[^{}]*\{[^}]*\})*[^}]*\}/g, '');
  assert.match(outsideMedia, /\.gatefold\.gf-wide \.gf-camera\{left:calc\(50% - 440px\)\}/);
  assert.match(outsideMedia, /\.gatefold\.gf-wide \.gf-info\{left:calc\(50% - 190px\)/);
});

test('the title and the side names are written once', () => {
  assert.doesNotMatch(view, /gf-info-title|gf-side-wear-label/);
});
