// On-device data: test history + money-saved total (localStorage only).
// A test record stores its inputs + seedKey so its I-V curve can be
// regenerated deterministically at any time (see physics.simulateSweep).
import { simulateSweep, analyzeSweep } from './physics.js'

const HISTORY_KEY = 'powergrade.history.v1'

function makeRecord({ brand, model, serial, labelW, labelIsc, labelVoc, condition, askingRs, daysAgo, seedKey }) {
  const sweep = simulateSweep({ labelW, condition, labelIsc, seedKey })
  const r = analyzeSweep(sweep, { labelW, labelIsc, labelVoc, askingRs })
  const date = new Date(Date.now() - daysAgo * 86400000)
  return {
    id: `${date.getTime()}-${seedKey}`,
    date: date.toISOString(),
    brand, model, serial, labelW, labelIsc, labelVoc, condition, askingRs, seedKey,
    voc: r.voc, isc: r.isc, vmp: r.vmp, imp: r.imp, pmax: r.pmax,
    correctedPmax: r.correctedPmax, health: r.health, grade: r.grade, ff: r.ff,
    wattClass: r.wattClass, fairPrice: r.fairPrice, saved: r.saved,
    rateRsPerW: r.rateRsPerW, dna: r.dna, faultKind: r.fault.kind, tempC: r.tempC,
  }
}

// Demo seed: four tests whose saved amounts sum to the design's Rs 18,450,
// the most recent being the spec's worked example (Jinko 250W, Weak).
function seedHistory() {
  const jinko = makeRecord({
    brand: 'Jinko Solar', model: 'JKM250P-60', serial: 'SN-250-88412',
    labelW: 250, labelIsc: 9.1, labelVoc: 38.5, condition: 'weak',
    askingRs: 23750, daysAgo: 0, seedKey: 'JKM250P-60',
  })
  const longi = makeRecord({
    brand: 'Longi', model: 'LR5-72HPH-550M', serial: 'SN-550-20931',
    labelW: 550, labelIsc: 13.9, labelVoc: 49.8, condition: 'healthy',
    askingRs: 0, daysAgo: 1, seedKey: 'LR5-550M',
  })
  longi.askingRs = longi.fairPrice + 4600
  longi.saved = 4600
  const ja = makeRecord({
    brand: 'JA Solar', model: 'JAM60S10-250', serial: 'SN-250-55107',
    labelW: 250, labelIsc: 9.1, labelVoc: 38.5, condition: 'healthy',
    askingRs: 0, daysAgo: 3, seedKey: 'JAM60S10',
  })
  ja.askingRs = ja.fairPrice + 3650
  ja.saved = 3650
  const canadian = makeRecord({
    brand: 'Canadian Solar', model: 'CS3K-50P', serial: 'SN-50-08712',
    labelW: 50, labelIsc: 2.95, labelVoc: 22.3, condition: 'weak',
    askingRs: 0, daysAgo: 5, seedKey: 'CS3K-50P',
  })
  canadian.askingRs = canadian.fairPrice + 4215
  canadian.saved = 4215
  return [jinko, longi, ja, canadian]
}

export function loadHistory() {
  try {
    const raw = localStorage.getItem(HISTORY_KEY)
    if (raw) return JSON.parse(raw)
  } catch { /* corrupted storage falls through to seed */ }
  const seeded = seedHistory()
  saveHistory(seeded)
  return seeded
}

export function saveHistory(list) {
  try { localStorage.setItem(HISTORY_KEY, JSON.stringify(list)) } catch { /* storage full/blocked */ }
}

export function addTest(record) {
  const list = [record, ...loadHistory()]
  saveHistory(list)
  return list
}

// Build a history record from a completed test run (Test flow, Round 2).
// Same shape as the seeded records: the curve is not stored — it stays
// regenerable from labelW + condition + seedKey via simulateSweep.
export function recordFromResult({ inputs, result }) {
  const now = new Date()
  return {
    id: `${now.getTime()}-${inputs.seedKey}`,
    date: now.toISOString(),
    brand: inputs.brand || 'Unknown panel',
    model: inputs.model || '—',
    serial: inputs.serial || '—',
    labelW: inputs.labelW, labelIsc: inputs.labelIsc, labelVoc: inputs.labelVoc,
    condition: inputs.condition, askingRs: inputs.askingRs, seedKey: inputs.seedKey,
    voc: result.voc, isc: result.isc, vmp: result.vmp, imp: result.imp, pmax: result.pmax,
    correctedPmax: result.correctedPmax, health: result.health, grade: result.grade, ff: result.ff,
    wattClass: result.wattClass, fairPrice: result.fairPrice, saved: result.saved,
    rateRsPerW: result.rateRsPerW, dna: result.dna, faultKind: result.fault.kind, tempC: result.tempC,
  }
}

export function deleteTest(id) {
  const list = loadHistory().filter((t) => t.id !== id)
  saveHistory(list)
  return list
}

// Rebuild the full Result bundle ({ inputs, sweep, result, record }) from a
// saved record. The curve was never stored — it regenerates deterministically
// from labelW + condition + seedKey, so the reopened Result is identical to
// the one the user saw when the test ran.
export function bundleFromRecord(record) {
  const inputs = {
    brand: record.brand, model: record.model, serial: record.serial,
    labelW: record.labelW, labelIsc: record.labelIsc, labelVoc: record.labelVoc,
    condition: record.condition, askingRs: record.askingRs,
    rateRsPerW: record.rateRsPerW, seedKey: record.seedKey,
  }
  const sweep = simulateSweep({
    labelW: record.labelW, condition: record.condition,
    labelIsc: record.labelIsc, seedKey: record.seedKey,
  })
  const result = analyzeSweep(sweep, {
    labelW: record.labelW, labelIsc: record.labelIsc, labelVoc: record.labelVoc,
    rateRsPerW: record.rateRsPerW, askingRs: record.askingRs,
  })
  return { inputs, sweep, result, record }
}

export function moneySavedTotal(history = loadHistory()) {
  return history.reduce((sum, t) => sum + (t.saved || 0), 0)
}

// Systems (feature 17, Round 5): named groups of saved tests — one rooftop,
// one string of panels. A system stores only record ids; the records
// themselves stay in history, so deleting a test quietly shrinks any system
// it belonged to (the Systems view resolves ids against live history).
const SYSTEMS_KEY = 'powergrade.systems.v1'

export function loadSystems() {
  try {
    const raw = localStorage.getItem(SYSTEMS_KEY)
    if (raw) return JSON.parse(raw)
  } catch { /* corrupted/unavailable storage → no systems yet */ }
  return []
}

export function saveSystems(list) {
  try { localStorage.setItem(SYSTEMS_KEY, JSON.stringify(list)) } catch { /* storage full/blocked */ }
}

export function createSystem(name, recordIds) {
  const system = {
    id: `sys-${Date.now()}`,
    name: (name || '').trim() || 'Unnamed system',
    recordIds: [...recordIds],
    createdAt: new Date().toISOString(),
  }
  saveSystems([system, ...loadSystems()])
  return system
}

export function deleteSystem(id) {
  const list = loadSystems().filter((s) => s.id !== id)
  saveSystems(list)
  return list
}
