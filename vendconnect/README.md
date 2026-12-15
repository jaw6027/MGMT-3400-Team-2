# VendConnect | MGMT 3400 Team 2

Open index.html in a modern browser or run `python3 -m http.server 3003 --bind 127.0.0.1` here and visit http://127.0.0.1:3003. No build or external dependencies are needed. For consistent storage use the same server address and browser profile.

## Class demonstration

1. Start with Sample data. Compare VM-01 and VM-02 in Overview. Revenue bars show additional sales, while net contribution accounts for costs.
2. In Product votes, cast a vote for sparkling water. Compare preferences before testing a new product at one machine. Votes can be repeated and do not guarantee sales.
3. In Loyalty, redeem Member 01's reward. The proposed rule deducts ten purchases for one free item. Use anonymous IDs per machine.
4. In ROI calculator, compare $350 in promotional sales with a $200 baseline. Subtract $65 in incremental costs and $40 in advertising to obtain $45 net and 112.5% ROI. Save campaigns separately in Campaigns using the $150 increase as extra revenue. Avoid overlapping attribution. Use the calculator for sales declines.
5. Switch to My records to start empty. Edits persist separately in local storage. Clearing site data removes records. The calculator is temporary.

This classroom prototype tracks manually entered figures and rewards on one device. It does not synchronize with machines or other apps, verify votes, send promotions or dispense rewards. The $36,500 annual projection comes from the pitch deck. All sample outcomes are fictional.

## Check

From this folder run `python3 check.py` with Python Playwright and Chromium installed at /usr/bin/chromium. It runs a temporary loopback server for desktop and phone-width smoke tests.
