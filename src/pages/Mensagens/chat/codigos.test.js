import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EMOTICONS, separar } from './codigos.js'

const ler = (t) => separar(t).map((p) => (typeof p === 'string' ? p : `<${p.nome}>`)).join('')

test('todo código vira o desenho certo, em maiúscula ou minúscula', () => {
  for (const [codigo, nome] of Object.entries(EMOTICONS)) {
    assert.equal(ler(codigo), `<${nome}>`)
    assert.equal(ler(`oi ${codigo.toLowerCase()}!`), `oi <${nome}>!`)
  }
})

test('seguidos e colados na palavra funcionam', () => {
  assert.equal(ler('valeu:) :):D\n(y)'), 'valeu<sorriso> <sorriso><riso>\n<joia>')
})

test('texto comum fica intacto', () => {
  for (const t of ['obs:Pedro', 'item(n) e grupo(l)', 'http://a.com/:Dx', '14:00', '(nota)', '', 'C:Documentos']) assert.equal(ler(t), t)
})
