# Still Water Church Finances

Tracks the money of SDA Still Water church: what comes in, what goes out, and what each ministry's fund holds.

## Language

**Category**:
A named purse of church money, such as Lunch, Construction or Youth Fund, that holds its own balance. Every **Transaction** belongs to exactly one Category.
_Avoid_: Fund, account, budget line

**Transaction**:
A single movement of money into or out of a **Category**, on a given date, through a **Channel**.
_Avoid_: Entry, record, payment

**Income**:
A **Transaction** that adds money to a **Category**, such as an offering or a contribution.
_Avoid_: Receipt, deposit

**Expense**:
A **Transaction** that takes money out of a **Category**.
_Avoid_: Withdrawal, spending

**Channel**:
Where the cash physically sits for a **Transaction**: the bank or petty cash.
_Avoid_: Account, wallet

**Balance**:
What a **Category** currently holds: its opening balance plus all **Income** minus all **Expense**.
_Avoid_: Total, remaining

**Report**:
A view of **Transactions** and **Balances** for a chosen period: a day, a week or a month.
_Avoid_: Statement, summary

**Split**:
One deposit shared across several **Categories**, producing one **Income** per Category whose amounts add up to the deposit.
_Avoid_: Allocation, distribution

**Transfer**:
Money moved between two **Categories**, or between the two **Channels**, recorded as one action that changes both sides.
_Avoid_: Loan, swap

**Archived category**:
A **Category** that keeps its history but takes no new **Transactions**. Categories are archived, never deleted.
_Avoid_: Deleted category, inactive

**Opening balance**:
The **Balance** a **Category** starts with, entered once. Zero unless set.
_Avoid_: Balance brought forward, initial amount

**Treasurer**, **Assistant**, **Viewer**:
The three roles. Treasurer and Assistant can add **Transactions**; Viewer can only look.
_Avoid_: Admin, user
