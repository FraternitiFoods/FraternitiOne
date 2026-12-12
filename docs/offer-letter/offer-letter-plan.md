# Fraterniti One: Offer Letter Generator (V1)

## 1. Mental model
HR form bharta hai -> right side mein letter ka live preview -> "Download PDF" -> record save -> list se dobara download ya edit.

    Sidebar "Offer Letter" -> /offer-letter (list of past letters)
                                |-- "New offer letter" -> form + live preview
    Form values -> one PDF template (+ tulsi-letterhead.jpg as background) -> preview AND download
    Download -> row saved in DB

Ek hi template preview aur download dono banata hai, isliye jo dikhega wahi milega.

## 2. Decisions (confirmed)
- Access: Admin + new role "HR". HR sirf yahi page dekhe. Franchisee ko kabhi nahi.
- V1 single letter. Bulk (Excel upload -> ZIP) later, abhi mat banao.
- Sirf Tulsi letterhead.
- Output: PDF download only. No email, no Word.
- Preview live, letter text locked (sirf form fields badalte hain).
- Signatures blank (pen se).
- Branch: new-main.

## 3. Form (simple, upar se neeche, bade labels)
| # | Field | Type | Rule |
|---|---|---|---|
| 1 | Letter date | date | default today (IST), editable |
| 2 | Candidate full name | text | required. "Dear" mein pehla word, neeche poora naam |
| 3 | Position | 2 buttons: Chef / Other | Other -> "Position name" box (required) |
| 4 | Outlet city | text | required. Letter mein "TULSI, {city}" |
| 5 | Reporting date | date | required |
| 6 | Accept by | date | default = reporting date, editable. Manual change ke baad overwrite mat karo |
| 7 | Monthly salary | number | required, whole rupees > 0 |
| 8 | Company (hospitality) name | text + suggestions | required, UPPERCASE mein save |
| 9 | Footer address | text + suggestions | required. Company chunne par uska last used address auto-fill |

Suggestions pehle save hue letters se aayein (alag master table nahi).

## 4. Formatting rules
- Date: 10-Dec-2026 (teeno jagah same format).
- Salary: INR 23,000/- (Twenty Three Thousand only). Indian grouping (1,20,000) aur Indian words (Lakh, Crore).
- {position}: Chef -> "Chef". Other -> typed text.

## 5. Exact letter text (ek word mat badalna)
**Bold** = bold. {x} = form value.

{letterDate}

Dear {firstName},

{company} Associate is delighted to extend an offer of employment to you for the position of {position}. We have been impressed with your qualifications and experience, and we believe you will make a valuable addition and will make the outlet successful and profitable.

This letter outlines the general terms and conditions of your employment:

**Position & Outlet**

**{position}** at TULSI, {city}

**Reporting Date**

The reporting date is {reportingDate}.

**Salary**

Your Monthly salary will be INR {salary}/- ({salaryWords} only)

**Reporting Line**

IF Chef:
You will be directly reporting to the Corporate Chef and Culinary Director, who will both be guiding and supporting you and your team in each step and when required.

IF Other:
You will be directly reporting to the Restaurant Manager and dotted line with the Corporate Chef who will be guiding and supporting you and your team in each step and when required.

In the event that you decide to resign from your position, you need to give one-month prior written notice in advance.

To accept this offer, please sign and return one copy of this letter by {acceptBy}, indicating your acceptance of the terms and conditions outlined herein.

**Declaration**

I have read and understood the offer letter. I herewith accept all the terms. I acknowledge that the information accessed during my work will be confidential. Information shall not be divulged at any point in time to anybody outside the organization except when required and authorized in writing during the work.

Warm Regards!

[left] {company}                [right] **Authorized Signatory**

[left] Acknowledged & Accepted   [right] {fullName}

Footer (centered, bold):
{company}
{footerAddress}

## 6. Layout (measured from the original PDF, units = pt)
- Page A4, 595.44 x 841.92. Exactly ONE page.
- Background: tulsi-letterhead.jpg at x = -14.9, y = -26.15, width = 625.1, height = 884.2 (bleeds off the page). Watermark isi image mein hai.
- Body: Times-Roman 12pt, black, left x = 72, right margin 72, left aligned (not justified), line pitch 13.9.
- Paragraph gap: ek blank line (baseline to baseline about 28).
- Baselines from top: date 76.9, "Dear" 107.4, first paragraph 135.0, "Position & Outlet" 232.5, "Warm Regards!" 648.8, company/signatory 676.6, accepted row 704.2.
- Signature rows: right column starts at x = 401.
- Footer: Calibri Bold look -> use Carlito Bold (free, same metrics), 11pt, centered, baselines 779.8 and 794.5. "1st", "12th" etc. mein suffix superscript.

## 7. Tech
- PDF: @react-pdf/renderer (single <OfferLetterDocument> component). Built-in Times-Roman; register Carlito from a font file in the repo. No headless Chrome (Vercel par bhaari).
- DB table OfferLetter: id, letterDate, fullName, positionType (CHEF|OTHER), positionName, city, reportingDate, acceptBy, salary (int), company, footerAddress, createdBy, createdAt, updatedAt.
- PDF store nahi karni; saved fields se dobara generate hoti hai.
- Role check server side par bhi (page + API/actions), sirf sidebar hide karna kaafi nahi.

## 8. List page
Columns: Name, Position, City, Reporting date, Salary, Made by, Made on. Search by name. Actions: Download, Edit. Edit same record update karta hai.

## 9. Phases
1. Template + PDF (sample data), original se side-by-side match.
2. Form + live preview + download.
3. DB, save, list, edit.
4. HR role, sidebar, access checks.

## 10. Done when
- [ ] Sample data (Rahul Mangar, Other/Captain, Bangalore, 23000, 10-Dec, reporting 11-Dec) original jaisa dikhta hai, sirf section 2/4/5 ke changes ke saath
- [ ] Chef select karne par position "Chef" aur chef wali reporting line
- [ ] Lambe naam/company/address/1,25,000 salary par bhi ek hi page, kuch overlap nahi
- [ ] HR login par sirf Offer Letter; franchisee URL type karke bhi andar nahi ja sakta
- [ ] List se re-download same letter deta hai
