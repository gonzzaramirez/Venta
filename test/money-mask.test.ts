import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  cleanMoneyValue,
  computeMoneyEdit,
  deleteMoneyChar,
  formatRawMoney,
  rawMoneyFromProp,
} from '../lib/money-mask';
import { parseMoneyCents } from '../lib/money-validation';

test('formatRawMoney formats thousands with dot and decimals with comma, preserving trailing comma', () => {
  assert.equal(formatRawMoney('25000'), '25.000');
  assert.equal(formatRawMoney('1234567'), '1.234.567');
  assert.equal(formatRawMoney('1234.5'), '1.234,5');
  assert.equal(formatRawMoney('25000.'), '25.000,');
  assert.equal(formatRawMoney(''), '');
});

test('typing digits one by one inserts thousand dots and keeps cursor at end', () => {
  let raw = '';
  for (const ch of '25000') {
    const before = formatRawMoney(raw);
    const nextDisplay = before + ch;
    const res = computeMoneyEdit(raw, nextDisplay, nextDisplay.length);
    raw = res.raw;
    assert.equal(res.cursor, formatRawMoney(raw).length);
  }
  assert.equal(formatRawMoney(raw), '25.000');

  const more = computeMoneyEdit(raw, formatRawMoney(raw) + '5', formatRawMoney(raw).length + 1);
  assert.equal(more.raw, '250005');
  assert.equal(formatRawMoney(more.raw), '250.005');
  assert.equal(more.cursor, 7);
});

test('decimal typing accepts comma and dot keys, caps at 2 decimals and ignores duplicate separator', () => {
  let res = computeMoneyEdit('25000', '25.000,', 7);
  assert.equal(res.raw, '25000.');
  assert.equal(cleanMoneyValue(res.raw), '25000');
  assert.equal(formatRawMoney(res.raw), '25.000,');

  res = computeMoneyEdit(res.raw, '25.000,5', res.cursor + 1);
  assert.equal(formatRawMoney(res.raw), '25.000,5');

  res = computeMoneyEdit(res.raw, '25.000,55', res.cursor + 1);
  assert.equal(formatRawMoney(res.raw), '25.000,55');

  // Tercer decimal se ignora.
  res = computeMoneyEdit(res.raw, '25.000,559', res.cursor + 1);
  assert.equal(formatRawMoney(res.raw), '25.000,55');

  // Segundo separador decimal tecleado al final se ignora (el valor no cambia y el cursor queda al final).
  const dup = computeMoneyEdit('1234.5', '1.234,5,', '1.234,5,'.length);
  assert.equal(formatRawMoney(dup.raw), '1.234,5');
  assert.equal(dup.cursor, formatRawMoney(dup.raw).length);

  // Punto tecleado actúa como decimal.
  const dotDec = computeMoneyEdit('12', '12.', 3);
  assert.equal(formatRawMoney(dotDec.raw), '12,');
});

test('inserting in the middle keeps cursor anchored right after inserted digits', () => {
  // En "25.000", cursor en índice 4 ("25.0|00") e inserta "5" -> raw "250" + "5" + "00" = 250500 -> "250.500".
  const start = formatRawMoney('25000').slice(0, 4) + '5' + formatRawMoney('25000').slice(4);
  const res = computeMoneyEdit('25000', start, 5);
  assert.equal(res.raw, '250500');
  assert.equal(formatRawMoney(res.raw), '250.500');
  assert.equal(formatRawMoney(res.raw)[res.cursor - 1], '5');
});

test('deleting with Backspace/Delete skips visual thousand dots without shifting value wrongly', () => {
  // "25.000" cursor justo después del punto (índice 3) -> borra el 5 y el punto visual, queda 2.000.
  const back = deleteMoneyChar('25000', 3, 'backward');
  assert.equal(back.raw, '2000');
  assert.equal(formatRawMoney(back.raw), '2.000');
  assert.equal(back.cursor, 1);

  // Borrar último decimal con backspace conserva la coma mientras se edita; valor guardado limpio.
  const backDec = deleteMoneyChar('1234.5', formatRawMoney('1234.5').length, 'backward');
  assert.equal(backDec.raw, '1234.');
  assert.equal(cleanMoneyValue(backDec.raw), '1234');
  const backComma = deleteMoneyChar(backDec.raw, backDec.cursor, 'backward');
  assert.equal(formatRawMoney(backComma.raw), '1.234');

  // Delete forward justo antes de un punto visual saltea el punto y borra el dígito siguiente.
  const fwd = deleteMoneyChar('25000', 2, 'forward');
  assert.equal(fwd.raw, '2500');
  assert.equal(formatRawMoney(fwd.raw), '2.500');
});

test('props with comma decimals and hidden clean values keep stored data free of thousand dots', () => {
  assert.equal(rawMoneyFromProp('1234,56'), '1234.56');
  assert.equal(formatRawMoney(rawMoneyFromProp('1234,56')), '1.234,56');
  assert.equal(cleanMoneyValue('1234.'), '1234');
  assert.equal(parseMoneyCents(cleanMoneyValue('25000.')), 2_500_000);
});
