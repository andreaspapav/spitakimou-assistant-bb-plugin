"""Discover the owner's selected Zoho Mail MCP tools without logging its secret URL."""
import argparse
import json
import re
from pathlib import Path
from urllib.parse import urlsplit
import requests
from dotenv import dotenv_values


class ZohoError(Exception):
    pass


def validate_endpoint(value):
    try:
        url = urlsplit(value)
        host = url.hostname or ''
        provider_host = host == 'mcp.zoho.eu' or re.fullmatch(r'[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.zohomcp\.eu', host)
        valid = (url.scheme == 'https' and provider_host
                 and url.port in (None, 443) and not url.username and not url.password and not url.fragment)
    except (ValueError, TypeError):
        valid = False
    if not valid:
        raise ZohoError('The connection needs the HTTPS EU Zoho MCP server URL from its Connect page')
    return value


def decode_message(body, request_id):
    try:
        candidates = [json.loads(body)]
    except ValueError:
        candidates = []
        for block in body.replace('\r\n', '\n').split('\n\n'):
            payload = '\n'.join(line[5:].lstrip() for line in block.splitlines() if line.startswith('data:'))
            if payload:
                try:
                    candidates.append(json.loads(payload))
                except ValueError:
                    pass
    for candidate in candidates:
        if isinstance(candidate, dict) and candidate.get('id') == request_id:
            if 'error' in candidate:
                raise ZohoError('Zoho refused the MCP request; check the server authorization and enabled Mail tools')
            if isinstance(candidate.get('result'), dict):
                return candidate['result']
    raise ZohoError('Zoho returned an incomplete or unsupported MCP response')


class MailMCP:
    def __init__(self, endpoint):
        self.endpoint = validate_endpoint(endpoint)
        self.session = requests.Session()
        self.headers = {'Accept': 'application/json, text/event-stream', 'Content-Type': 'application/json'}
        self.sequence = 0

    def request(self, method, params, notification=False):
        self.sequence += 1
        payload = {'jsonrpc': '2.0', 'method': method, 'params': params}
        if not notification:
            payload['id'] = self.sequence
        try:
            with self.session.post(self.endpoint, json=payload, headers=self.headers,
                                   timeout=(10, 30), allow_redirects=False, stream=True) as response:
                if not response.ok or response.is_redirect:
                    raise ZohoError(f'Zoho MCP returned HTTP {response.status_code}; verify the connection in Zoho')
                session_id = response.headers.get('Mcp-Session-Id')
                if session_id:
                    self.headers['Mcp-Session-Id'] = session_id
                if notification:
                    return {}
                chunks = []; size = 0
                for chunk in response.iter_content(8192):
                    size += len(chunk)
                    if size > 2_000_000:
                        raise ZohoError('Zoho MCP response exceeded the supported size')
                    chunks.append(chunk)
                return decode_message(b''.join(chunks).decode('utf-8'), self.sequence)
        except ZohoError:
            raise
        except Exception:
            # Request exceptions can contain the credential-bearing endpoint.
            raise ZohoError('Zoho MCP could not be reached; private connection details were not logged') from None

    def tools(self):
        try:
            hello = self.request('initialize', {'protocolVersion': '2025-03-26', 'capabilities': {},
                                               'clientInfo': {'name': 'Spitakimou Assistant', 'version': '0.1.0'}})
            self.headers['MCP-Protocol-Version'] = hello.get('protocolVersion', '2025-03-26')
            self.request('notifications/initialized', {}, notification=True)
            tools = []; cursor = None; seen = set()
            while True:
                page = self.request('tools/list', {'cursor': cursor} if cursor else {})
                tools.extend(page.get('tools', []))
                cursor = page.get('nextCursor')
                if not cursor:
                    return tools
                if cursor in seen or len(seen) > 50:
                    raise ZohoError('Zoho tool discovery did not finish')
                seen.add(cursor)
        finally:
            self.session.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('command', choices=['tools'])
    parser.add_argument('--root', required=True, type=Path)
    args = parser.parse_args(); root = args.root.resolve()
    values = dotenv_values(root / '.env.integrations')
    try:
        endpoint = values.get('ZOHO_MAIL_MCP_URL')
        if not endpoint:
            raise ZohoError('Waiting for the Zoho Mail connection URL in BB’s secure form')
        tools = MailMCP(endpoint).tools()
        inventory = {'status': 'tool_discovery_succeeded', 'region': 'EU', 'tools': tools}
        (root / 'reports' / 'zoho-tool-inventory.json').write_text(json.dumps(inventory, indent=2) + '\n')
        print(json.dumps({'status': inventory['status'], 'tool_count': len(tools),
                          'tools': [{'name': x.get('name'), 'description': str(x.get('description', ''))[:500],
                                     'annotations': x.get('annotations', {})} for x in tools]}, ensure_ascii=False))
    except ZohoError as error:
        print(json.dumps({'status': 'not_connected', 'error': str(error)}))
        raise SystemExit(1)


if __name__ == '__main__':
    main()
