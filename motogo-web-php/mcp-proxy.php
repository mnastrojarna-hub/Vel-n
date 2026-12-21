<?php
// ===== MotoGo24 — MCP server na vlastní doméně (https://www.motogo24.cz/mcp) =====
// Přeposílá požadavky AI klientů (ChatGPT, Claude…) beze změny na edge funkci
// Supabase `mcp-server` a vrací její odpověď. Logika serveru zůstává JEN v edge
// funkci (nasazuje se gitem); tady je jen tenký most, aby server běžel na doméně
// MotoGo24 (ověření domény OpenAI, logo v konektorech). PHP 7.4+ kompatibilní.

if (!defined('SUPABASE_URL')) require_once __DIR__ . '/config.php';
$target = SUPABASE_URL . '/functions/v1/mcp-server';
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, GET, OPTIONS');
header('Access-Control-Allow-Headers: authorization, content-type, accept, x-api-key, mcp-session-id, mcp-protocol-version');
header('Access-Control-Expose-Headers: mcp-session-id');
header('X-Robots-Tag: noindex');
header('Cache-Control: no-store');

if ($method === 'OPTIONS') { http_response_code(204); exit; }
if ($method !== 'GET' && $method !== 'POST') {
    http_response_code(405);
    header('Allow: POST, GET, OPTIONS');
    exit;
}

$fwd = [];
$pass = ['CONTENT_TYPE' => 'Content-Type', 'HTTP_ACCEPT' => 'Accept', 'HTTP_X_API_KEY' => 'X-Api-Key',
         'HTTP_MCP_SESSION_ID' => 'Mcp-Session-Id', 'HTTP_MCP_PROTOCOL_VERSION' => 'Mcp-Protocol-Version'];
foreach ($pass as $k => $h) {
    if (!empty($_SERVER[$k])) $fwd[] = $h . ': ' . $_SERVER[$k];
}
$ua = $_SERVER['HTTP_USER_AGENT'] ?? 'mcp-client';
$fwd[] = 'User-Agent: ' . substr($ua, 0, 200) . ' (via motogo24.cz/mcp)';
if (!empty($_SERVER['REMOTE_ADDR'])) $fwd[] = 'X-Forwarded-For: ' . $_SERVER['REMOTE_ADDR'];

$ch = curl_init($target);
$respHeaders = [];
curl_setopt_array($ch, [
    CURLOPT_CUSTOMREQUEST => $method,
    CURLOPT_HTTPHEADER => $fwd,
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_CONNECTTIMEOUT => 10,
    CURLOPT_TIMEOUT => 60,
    CURLOPT_HEADERFUNCTION => function ($c, $line) use (&$respHeaders) {
        $p = strpos($line, ':');
        if ($p !== false) $respHeaders[strtolower(trim(substr($line, 0, $p)))] = trim(substr($line, $p + 1));
        return strlen($line);
    },
]);
if ($method === 'POST') {
    $body = file_get_contents('php://input');
    if (strlen($body) > 1048576) { http_response_code(413); exit; }
    curl_setopt($ch, CURLOPT_POSTFIELDS, $body);
}
$out = curl_exec($ch);
$code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
curl_close($ch);

if ($out === false || $code === 0) {
    http_response_code(502);
    header('Content-Type: application/json');
    echo '{"jsonrpc":"2.0","id":null,"error":{"code":-32603,"message":"MotoGo24 MCP server temporarily unavailable"}}';
    exit;
}
http_response_code($code);
foreach (['content-type' => 'Content-Type', 'mcp-session-id' => 'Mcp-Session-Id', 'allow' => 'Allow'] as $k => $h) {
    if (isset($respHeaders[$k])) header($h . ': ' . $respHeaders[$k]);
}
echo $out;
