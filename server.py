import json
import re
from datetime import date
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
from pathlib import Path
from urllib.parse import urlparse

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill


ROOT = Path(__file__).resolve().parent
MAX_REQUEST_SIZE = 5 * 1024 * 1024
XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


def build_workbook(payload):
    key = payload.get("key")
    habits = payload.get("habits")
    checks = payload.get("checks")
    if not isinstance(key, str) or not re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", key):
        raise ValueError("Month must use the YYYY-MM format.")
    if not isinstance(habits, list) or not all(isinstance(item, str) and item.strip() for item in habits):
        raise ValueError("Habits must be a list of non-empty names.")
    if len(habits) > 250 or len(set(habits)) != len(habits):
        raise ValueError("Habit list is too large or contains duplicate names.")
    if not isinstance(checks, dict):
        raise ValueError("Checks must be an object.")

    year, month = (int(part) for part in key.split("-"))
    days = (date(year + (month == 12), month % 12 + 1, 1) - date(year, month, 1)).days
    workbook = Workbook()
    sheet = workbook.active
    sheet.title = date(year, month, 1).strftime("%b %Y")
    sheet.append([date(year, month, 1).strftime("%B %Y") + " Habit Tracker"])
    sheet.append(["Habit"] + list(range(1, days + 1)) + ["Goal", "Done", "Missed", "Progress"])
    sheet.freeze_panes = "B3"
    sheet.auto_filter.ref = f"A2:{sheet.cell(2, days + 5).coordinate}"

    for cell in sheet[1]:
        cell.font = Font(bold=True, color="FFFFFF", size=16)
        cell.fill = PatternFill("solid", fgColor="24664D")
    for cell in sheet[2]:
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = PatternFill("solid", fgColor="164632")
        cell.alignment = Alignment(horizontal="center")

    for row_number, habit in enumerate(habits, start=3):
        daily = checks.get(habit, {})
        if not isinstance(daily, dict):
            daily = {}
        completed = sum(1 for day in range(1, days + 1) if daily.get(str(day), daily.get(day)) is True)
        sheet.cell(row_number, 1, habit)
        for day in range(1, days + 1):
            sheet.cell(row_number, day + 1, "✓" if daily.get(str(day), daily.get(day)) is True else "")
        sheet.cell(row_number, days + 2, days)
        sheet.cell(row_number, days + 3, completed)
        sheet.cell(row_number, days + 4, days - completed)
        sheet.cell(row_number, days + 5, completed / days)
        sheet.cell(row_number, days + 5).number_format = "0%"

    sheet.column_dimensions["A"].width = 38
    for column in range(2, days + 2):
        sheet.column_dimensions[sheet.cell(2, column).column_letter].width = 5
    for column in range(days + 2, days + 6):
        sheet.column_dimensions[sheet.cell(2, column).column_letter].width = 12

    output = BytesIO()
    workbook.save(output)
    return output.getvalue(), f"Habit_Tracker_{key}.xlsx"


class TrackerHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def do_POST(self):
        if urlparse(self.path).path != "/export.xlsx":
            self.send_error(404, "Not found")
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length <= 0 or length > MAX_REQUEST_SIZE:
                raise ValueError("Request body must be between 1 byte and 5 MB.")
            payload = json.loads(self.rfile.read(length))
            if not isinstance(payload, dict):
                raise ValueError("Request body must be a JSON object.")
            content, filename = build_workbook(payload)
        except (ValueError, json.JSONDecodeError) as error:
            self.send_error(400, str(error))
            return

        self.send_response(200)
        self.send_header("Content-Type", XLSX_MIME)
        self.send_header("Content-Disposition", f'attachment; filename="{filename}"')
        self.send_header("Content-Length", str(len(content)))
        self.end_headers()
        self.wfile.write(content)


if __name__ == "__main__":
    address = ("127.0.0.1", 8000)
    print(f"Monthly Habit Tracker running at http://{address[0]}:{address[1]}/")
    ThreadingHTTPServer(address, TrackerHandler).serve_forever()
