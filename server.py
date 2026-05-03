"""
Local dev server for SMS E-Receipt.
Serves static files AND proxies SMS requests to the Android phone gateway.
Also saves bill records to a CSV file for bookkeeping.
"""

import http.server
import json
import csv
import urllib.request
import urllib.error
import os
from datetime import datetime

PORT = 8000
BILLS_FILE = 'bills.csv'


class ProxyHandler(http.server.SimpleHTTPRequestHandler):
    def do_POST(self):
        length = int(self.headers.get('Content-Length', 0))
        body = self.rfile.read(length)
        data = json.loads(body)

        if self.path == '/send-sms':
            self.handle_send_sms(data)
        elif self.path == '/save-bill':
            self.handle_save_bill(data)
        else:
            self.send_response(404)
            self.end_headers()

    def handle_send_sms(self, data):
        """Proxy SMS request to the Android phone gateway."""
        try:
            phone = data.get('phone', '')
            message = data.get('message', '')
            gateway = data.get('gateway', 'http://192.168.0.158:8080')

            gateway_url = gateway.rstrip('/') + '/send-sms'
            payload = json.dumps({
                'phone': phone,
                'message': message
            }).encode('utf-8')

            req = urllib.request.Request(
                gateway_url,
                data=payload,
                headers={'Content-Type': 'application/json'},
                method='POST'
            )
            resp = urllib.request.urlopen(req, timeout=10)
            result = resp.read().decode('utf-8')

            self.send_json(200, {'success': True, 'gateway_response': result})

        except urllib.error.URLError as e:
            self.send_json(502, {
                'success': False,
                'error': f'Cannot reach phone gateway: {str(e)}'
            })
        except Exception as e:
            self.send_json(500, {'success': False, 'error': str(e)})

    def handle_save_bill(self, data):
        """Save bill record to CSV file."""
        try:
            bills_path = os.path.join(
                os.path.dirname(os.path.abspath(__file__)), BILLS_FILE
            )
            file_exists = os.path.isfile(bills_path)

            now = datetime.now()
            phone = data.get('phone', '')
            shop = data.get('shopName', '')
            city = data.get('city', '')
            items = data.get('items', [])
            total = data.get('total', 0)

            # Format items as readable string
            items_str = ' | '.join([
                f"{it.get('name','')} x{it.get('qty',1)} Rs.{it.get('price',0)}"
                for it in items if it.get('name')
            ])

            with open(bills_path, 'a', newline='', encoding='utf-8') as f:
                writer = csv.writer(f)
                if not file_exists:
                    writer.writerow([
                        'Date', 'Time', 'Phone', 'Shop Name', 'City',
                        'Items', 'Total (Rs.)', 'Item Count'
                    ])
                writer.writerow([
                    now.strftime('%Y-%m-%d'),
                    now.strftime('%H:%M:%S'),
                    phone,
                    shop,
                    city,
                    items_str,
                    total,
                    len(items)
                ])

            self.send_json(200, {'success': True, 'file': BILLS_FILE})

        except Exception as e:
            self.send_json(500, {'success': False, 'error': str(e)})

    def send_json(self, code, obj):
        """Helper to send JSON response."""
        self.send_response(code)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Access-Control-Allow-Origin', '*')
        self.end_headers()
        self.wfile.write(json.dumps(obj).encode('utf-8'))

    def do_OPTIONS(self):
        """Handle CORS preflight."""
        self.send_response(200)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        self.end_headers()


if __name__ == '__main__':
    os.chdir(os.path.dirname(os.path.abspath(__file__)))
    with http.server.HTTPServer(('', PORT), ProxyHandler) as httpd:
        print(f'[OK] SMS Receipt server running at http://localhost:{PORT}')
        print(f'     Open http://localhost:{PORT}/index.html in your browser')
        print(f'     SMS proxy active - will forward to Android phone gateway')
        print(f'     Bills saved to {BILLS_FILE}')
        print(f'     Press Ctrl+C to stop')
        httpd.serve_forever()
