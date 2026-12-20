#!/usr/bin/env node
// MotoGo24 MCP (stdio) — tenký most mezi AI klientem (Claude Desktop, Cursor, Cline, VS Code…) a veřejným
// MCP serverem MotoGo24 (motopůjčovna / půjčovna motorek, Česko). Bez závislostí, Node 18+.
// Čte JSON-RPC zprávy po řádcích ze stdin, posílá je na HTTPS endpoint a odpověď píše na stdout.
// Server je jen pro čtení: nezakládá rezervace, nepracuje s osobními údaji ani platbami.
'use strict'

const ENDPOINT = process.env.MOTOGO24_MCP_URL || 'https://vnwnqteskbykeucanlhk.supabase.co/functions/v1/mcp-server'
const VERSION = require('./package.json').version

function write(msg) { process.stdout.write(JSON.stringify(msg) + '\n') }

async function forward(msg) {
  // Notifikace (bez id) server nepotvrzuje — klientovi se na ně neodpovídá.
  const isNotification = msg && (msg.id === undefined || msg.id === null)
  if (isNotification && typeof msg.method === 'string' && msg.method.startsWith('notifications/')) return
  try {
    const res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        'user-agent': `motogo24-mcp-npm/${VERSION}`,
        ...(process.env.MOTOGO24_API_KEY ? { 'x-api-key': process.env.MOTOGO24_API_KEY } : {}),
      },
      body: JSON.stringify(msg),
    })
    if (isNotification || res.status === 202) return
    const text = await res.text()
    let out
    try { out = JSON.parse(text) } catch { throw new Error(`HTTP ${res.status}: ${text.slice(0, 200)}`) }
    write(out)
  } catch (e) {
    if (!isNotification) write({ jsonrpc: '2.0', id: msg.id ?? null, error: { code: -32603, message: `MotoGo24 server unreachable: ${e.message}` } })
  }
}

let buf = ''
process.stdin.setEncoding('utf8')
process.stdin.on('data', (chunk) => {
  buf += chunk
  let i
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i).trim()
    buf = buf.slice(i + 1)
    if (!line) continue
    let msg
    try { msg = JSON.parse(line) } catch { write({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); continue }
    if (Array.isArray(msg)) msg.forEach((m) => forward(m)); else forward(msg)
  }
})
process.stdin.on('end', () => setTimeout(() => process.exit(0), 50))
