import unittest
from unittest.mock import patch
from zoho_mail import ZohoError, MailMCP, validate_endpoint, decode_message


class ZohoMailTests(unittest.TestCase):
    def test_secret_endpoint_cannot_be_sent_to_another_host_or_unencrypted(self):
        for value in ['http://mcp.zoho.eu/secret', 'https://mcp.zoho.eu.attacker.test/secret',
                      'https://user:password@mcp.zoho.eu/secret', 'https://mcp.zoho.com/secret',
                      'https://example.zohomcp.eu.attacker.test/secret', 'https://zohomcp.eu/secret',
                      'https://example.zohomcp.eu:8443/secret']:
            with self.assertRaises(ZohoError):
                validate_endpoint(value)
        self.assertEqual(validate_endpoint('https://mcp.zoho.eu/secret'), 'https://mcp.zoho.eu/secret')
        self.assertEqual(validate_endpoint('https://assistant-123.zohomcp.eu/mcp/secret/message'),
                         'https://assistant-123.zohomcp.eu/mcp/secret/message')

    def test_transport_never_logs_endpoint_from_request_errors(self):
        client = MailMCP('https://mcp.zoho.eu/secret-key')
        with patch.object(client.session, 'post', side_effect=RuntimeError('https://mcp.zoho.eu/secret-key')):
            with self.assertRaises(ZohoError) as caught:
                client.request('initialize', {})
        self.assertNotIn('secret-key', str(caught.exception))
        client.session.close()

    def test_json_and_sse_responses_match_request_and_ignore_notifications(self):
        self.assertEqual(decode_message('{"id":1,"result":{"tools":[]}}', 1), {'tools': []})
        self.assertEqual(decode_message('event: message\ndata: {"method":"ping"}\n\nevent: message\ndata: {"id":2,"result":{"tools":[]}}\n\n', 2), {'tools': []})
        with self.assertRaises(ZohoError):
            decode_message('{"id":3,"result":{"tools":[]}}', 1)


if __name__ == '__main__':
    unittest.main()
