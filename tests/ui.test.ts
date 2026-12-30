import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup as render } from 'react-dom/server'
import { Button, IconButton } from '../components/ui/Button'
import { MeshInboxButton } from '../components/ui/MeshInboxButton'
import { SiteLinks } from '../components/ui/SiteLinks'
import { ChoiceGroup } from '../components/ui/ChoiceGroup'
import { CharacterCount, CheckField } from '../components/ui/Fields'
import { CopyButton } from '../components/ui/CopyButton'
import { FileButton } from '../components/ui/FileButton'
import { PaperSwatches, StickerPalette } from '../components/ui/DiaryControls'

test('the inbox launcher uses a native non-submit dialog trigger', () => {
  const button = render(h(MeshInboxButton))
  assert.match(button, /type="button"/)
  assert.match(button, /aria-haspopup="dialog"/)
  assert.match(button, /data-mesh-open=""/)
  assert.match(button, /통합 편지함/)
  assert.match(render(h(SiteLinks, { variant: 'account' })), /data-mesh-open/)
  assert.doesNotMatch(render(h(SiteLinks, { variant: 'account', showInbox: false })), /data-mesh-open/)
})

test('button variants keep native submit and disabled semantics', () => {
  const save = render(
    h(Button, { type: 'submit', variant: 'solid', busy: true, busyLabel: '저장 중' }, '저장'),
  )
  assert.match(save, /type="submit"/)
  assert.match(save, /class="solid"/)
  assert.match(save, /disabled=""/)
  assert.match(save, /aria-busy="true"/)
  assert.match(save, />저장 중<\/button>/)
  const close = render(h(IconButton, { label: '닫기', children: '×' }))
  assert.match(close, /aria-label="닫기"/)
  assert.match(close, /type="button"/)
})

test('controlled choices expose the selected option and retain normal keyboard focus', () => {
  const group = render(
    h(ChoiceGroup<string>, {
      label: '질문',
      value: 'b',
      variant: 'pill',
      onChange() {},
      options: [
        { value: 'a', content: '처음' },
        { value: 'b', content: '두 번째' },
      ],
    }),
  )
  assert.match(group, /role="group" aria-label="질문"/)
  assert.equal(group.match(/aria-pressed="true"/g)?.length, 1)
  assert.match(group, /aria-pressed="true">두 번째/)
  assert.doesNotMatch(group, /tabindex="-1"/i)
})

test('file pickers and check fields have native controls; counters match textarea limits', () => {
  const check = render(h(CheckField, { checked: true, children: '사진 포함', onChange() {} }))
  assert.match(check, /<label><input type="checkbox" checked=""\/>사진 포함<\/label>/)
  const file = render(h(FileButton, { accept: '.csv', onFile() {} }, '선택'))
  assert.match(file, /type="file" accept=".csv" hidden=""/)
  assert.match(file, /<button type="button">선택/)
  assert.equal(
    render(h(CharacterCount, { value: '안녕', max: 3000, as: 'span' })),
    '<span>2 / 3,000</span>',
  )
})

test('copy action renders its label without exposing clipboard data in the button', () => {
  const button = render(h(CopyButton, { value: 'private-example', onFallback() {}, children: '복사' }))
  assert.match(button, /복사/)
  assert.doesNotMatch(button, /private-example/)
})

test('paper swatches select one color; adding a sticker is distinct from selecting one', () => {
  const colors = render(h(PaperSwatches, { value: 1, onChange() {} }))
  assert.equal(colors.match(/aria-pressed="true"/g)?.length, 1)
  const palette = render(h(StickerPalette, { onPick() {} }))
  assert.doesNotMatch(palette, /aria-pressed=/)
  const sample = render(h(StickerPalette, { selected: 'star', onPick() {} }))
  assert.equal(sample.match(/aria-pressed="true"/g)?.length, 1)
})
