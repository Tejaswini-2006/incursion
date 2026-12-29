const STORAGE_KEY = "civicwatch_lang";
const SUPPORTED_LANGS = ["en", "mr", "hi"];

const dictionaries = {
  en: {
    // Navbar
    "nav.home": "Home",
    "nav.report": "Report Issue",
    "nav.issues": "View Issues",
    "nav.track": "Track Complaint",
    "nav.admin": "Admin",
    "nav.logout": "Logout",

    // Home page
    "home.title": "CivicWatch | Transparent Infrastructure Portal",
    "home.heroTitle": "Transparent Civic Infrastructure Monitoring",
    "home.heroSubtitle": "Empowering citizens to report, track, and resolve urban infrastructure challenges in real-time.",
    "home.reportBtn": "Report an Issue",
    "home.exploreBtn": "Explore Dashboard",
    "home.wardOverview": "Ward Performance Overview",

    // Report page
    "report.title": "Report Issue | CivicWatch",
    "report.heading": "Lodge a Complaint",
    "report.subtitle": "Help improve your city by reporting civic infrastructure issues.",
    "report.issueTypeLabel": "Issue Type",
    "report.selectIssue": "Select Issue",
    "report.wardLabel": "Ward / Area",
    "report.selectWard": "Select Ward",
    "report.descLabel": "Issue Description",
    "report.descPlaceholder": "Example: Garbage bins near main road have been overflowing for 3 days",
    "report.descHint": "Do not write your phone number or name here.",
    "report.photoLabel": "Upload Photo (optional)",
    "report.photoHint": "Automatically resized and compressed before submitting",
    "report.submitBtn": "Submit Report",
    "report.success": "Issue reported successfully!",
    "report.duplicateOne": "This issue was already reported. Your report has been added ({count} person reported this).",
    "report.duplicateMany": "This issue was already reported. Your report has been added ({count} people reported this).",
    "report.error": "Error submitting issue",
    "report.trackLink": "Track this complaint",

    // Issues page
    "issues.title": "Public Dashboard | CivicWatch",
    "issues.heading": "Recent Public Reports",
    "issues.wardPerf": "Ward Performance",
    "issues.idPrefix": "ID:",
    "issues.copyId": "Copy ID",
    "issues.copy": "Copy",
    "issues.copied": "Copied!",
    "issues.ward": "Ward:",
    "issues.status": "Status:",
    "issues.pendingDays": "Pending for {days} days",
    "issues.reportedOne": "{count} person reported this",
    "issues.reportedMany": "{count} people reported this",
    "issues.priority": "Priority:",
    "issues.priorityInfo": "Sorted by priority score (severity, reports, and days pending). Resolved issues appear last.",
    "priority.Critical": "Critical",
    "priority.High": "High",
    "priority.Medium": "Medium",
    "priority.Low": "Low",
    "issues.noComplaints": "No complaints yet",
    "issues.noImage": "No image",

    // Track page
    "track.title": "Track Complaint | CivicWatch",
    "track.heading": "Track Your Complaint",
    "track.subtitle": "Enter the complaint ID shown when you submitted your report.",
    "track.inputPlaceholder": "e.g. CW-A-2026-12345",
    "track.trackBtn": "Track",
    "track.enterId": "Please enter a complaint ID.",
    "track.notFound": "No complaint found with that ID.",
    "track.lookupError": "Error looking up complaint. Please try again.",
    "track.complaintId": "Complaint ID:",
    "track.ward": "Ward:",
    "track.status": "Status:",
    "track.daysPending": "Days Pending:",
    "track.daysValue": "{days} days",
    "track.reportedBy": "Reported By:",
    "track.person": "person",
    "track.people": "people",
    "track.historyHeading": "Status History",
    "track.currentStatus": "Current status",

    // Admin page
    "admin.title": "Admin Control | CivicWatch",
    "admin.heading": "Officer Control Panel",
    "admin.addSampleData": "Add sample data",
    "admin.addingSample": "Adding 15 sample complaints...",
    "admin.addedSample": "Added {count} sample complaints.",
    "admin.errorSample": "Error adding sample data.",
    "admin.colImage": "Image",
    "admin.colComplaintId": "Complaint ID",
    "admin.colIssue": "Issue",
    "admin.colWard": "Ward",
    "admin.colDate": "Date",
    "admin.colPriority": "Priority",
    "admin.colStatus": "Status",
    "admin.colUpdate": "Update",
    "admin.approvalsHeading": "Officer Approvals",
    "admin.colName": "Name",
    "admin.colEmail": "Email",
    "admin.colDepartment": "Department",
    "admin.colEmployeeId": "Employee ID",
    "admin.colPhone": "Phone",
    "admin.colAction": "Action",
    "admin.approve": "Approve",
    "admin.reject": "Reject",
    "admin.noPendingOfficers": "No pending officer registrations.",
    "admin.pendingBadgeOne": "{count} officer waiting for approval",
    "admin.pendingBadgeMany": "{count} officers waiting for approval",

    // Staff login & register page
    "login.title": "Staff Login | CivicWatch",
    "login.heading": "Staff Login",
    "login.subtitle": "Sign in with your approved staff account or register as an officer.",
    "login.tabLogin": "Login",
    "login.tabRegister": "Register Officer",
    "login.emailLabel": "Email",
    "login.emailPlaceholder": "officer@example.com",
    "login.passwordLabel": "Password",
    "login.passwordPlaceholder": "Enter your password",
    "login.signInBtn": "Sign In",
    "login.forgotPassword": "Forgot password?",
    "login.enterEmailForReset": "Please enter your email address first.",
    "login.resetEmailSent": "Password reset email sent. Check your inbox.",
    "login.fullNameLabel": "Full Name",
    "login.fullNamePlaceholder": "Enter your full name",
    "login.officialEmailLabel": "Official Email",
    "login.officialEmailPlaceholder": "officer@municipality.gov",
    "login.newPasswordLabel": "Password (min 6 characters)",
    "login.newPasswordPlaceholder": "Create a password",
    "login.departmentLabel": "Department",
    "login.selectDepartment": "Select Department",
    "login.wardLabel": "Ward",
    "login.employeeIdLabel": "Employee ID",
    "login.employeeIdPlaceholder": "e.g. EMP-1042",
    "login.phoneLabel": "Phone",
    "login.phonePlaceholder": "e.g. 9876543210",
    "login.registerBtn": "Submit Registration",
    "login.regSubmitted": "Registration submitted. An admin must approve your account.",
    "login.awaitingApproval": "Your account is awaiting admin approval",
    "login.accountRejected": "Your account has been rejected",
    "login.noProfile": "No staff profile found",
    "login.errInvalidCredential": "Email or password is incorrect",
    "login.errOperationNotAllowed": "Email/Password sign-in is not enabled in Firebase",
    "login.errTooManyRequests": "Too many attempts, try later",
    "login.errNetwork": "Network error",
    "login.errDefault": "Authentication error",

    // Canonical English Firestore values (display only)
    "issue.Pothole": "Pothole",
    "issue.Garbage Overflow": "Garbage Overflow",
    "issue.Broken Streetlight": "Broken Streetlight",
    "issue.Open Manhole": "Open Manhole",
    "issue.Water Leakage": "Water Leakage",

    "status.Reported": "Reported",
    "status.Acknowledged": "Acknowledged",
    "status.In Progress": "In Progress",
    "status.Resolution Submitted": "Resolution Submitted",
    "status.Resolved": "Resolved",

    "ward.Ward A": "Ward A",
    "ward.Ward B": "Ward B",
    "ward.Ward C": "Ward C",

    "dept.Roads & Infrastructure": "Roads & Infrastructure",
    "dept.Sanitation": "Sanitation",
    "dept.Electrical / Streetlights": "Electrical / Streetlights",
    "dept.Water Supply": "Water Supply",
    "dept.Drainage & Sewerage": "Drainage & Sewerage",
    "dept.General": "General",

    "role.admin": "Admin",
    "role.officer": "Officer"
  },

  mr: {
    // Navbar
    "nav.home": "मुख्यपृष्ठ",
    "nav.report": "तक्रार नोंदवा",
    "nav.issues": "तक्रारी पहा",
    "nav.track": "तक्रार तपासा",
    "nav.admin": "अ‍ॅडमिन",
    "nav.logout": "लॉग आउट",

    // Home page
    "home.title": "CivicWatch | पारदर्शक नागरी सेवा पोर्टल",
    "home.heroTitle": "सार्वजनिक समस्यांची पारदर्शक देखरेख",
    "home.heroSubtitle": "तुमच्या परिसरातील समस्या नोंदवा, त्यांची स्थिती तपासा आणि लवकर निराकरण मिळवा.",
    "home.reportBtn": "तक्रार नोंदवा",
    "home.exploreBtn": "डॅशबोर्ड पहा",
    "home.wardOverview": "प्रभाग कामगिरी आढावा",

    // Report page
    "report.title": "तक्रार नोंदवा | CivicWatch",
    "report.heading": "तक्रार नोंदवा",
    "report.subtitle": "तुमच्या परिसरातील नागरी समस्या कळवून शहर सुधारण्यास मदत करा.",
    "report.issueTypeLabel": "समस्येचा प्रकार",
    "report.selectIssue": "समस्या निवडा",
    "report.wardLabel": "प्रभाग / परिसर",
    "report.selectWard": "प्रभाग निवडा",
    "report.descLabel": "समस्येचे वर्णन",
    "report.descPlaceholder": "उदाहरण: मुख्य रस्त्यावरील कचराकुंडी ३ दिवसांपासून भरून वाहत आहे",
    "report.descHint": "इथे तुमचा फोन नंबर किंवा नाव लिहू नका.",
    "report.photoLabel": "फोटो अपलोड करा (ऐच्छिक)",
    "report.photoHint": "सबमिट करण्यापूर्वी फोटो आपोआप लहान केला जाईल",
    "report.submitBtn": "तक्रार सबमिट करा",
    "report.success": "तक्रार यशस्वीरित्या नोंदवली!",
    "report.duplicateOne": "ही तक्रार आधीच नोंदवलेली आहे. तुमची नोंद जोडली आहे ({count} व्यक्तीने ही तक्रार केली आहे).",
    "report.duplicateMany": "ही तक्रार आधीच नोंदवलेली आहे. तुमची नोंद जोडली आहे ({count} जणांनी ही तक्रार केली आहे).",
    "report.error": "तक्रार नोंदवताना अडचण आली",
    "report.trackLink": "या तक्रारीची स्थिती पहा",

    // Issues page
    "issues.title": "सार्वजनिक डॅशबोर्ड | CivicWatch",
    "issues.heading": "नुकत्याच नोंदवलेल्या तक्रारी",
    "issues.wardPerf": "प्रभाग कामगिरी",
    "issues.idPrefix": "आयडी:",
    "issues.copyId": "आयडी कॉपी करा",
    "issues.copy": "कॉपी करा",
    "issues.copied": "कॉपी झाले!",
    "issues.ward": "प्रभाग:",
    "issues.status": "स्थिती:",
    "issues.pendingDays": "{days} दिवसांपासून प्रलंबित",
    "issues.reportedOne": "{count} व्यक्तीने ही तक्रार केली आहे",
    "issues.reportedMany": "{count} जणांनी ही तक्रार केली आहे",
    "issues.priority": "प्राधान्य:",
    "issues.priorityInfo": "तक्रारी प्राधान्यक्रमानुसार दाखवल्या आहेत (गंभीरता, तक्रार संख्या आणि प्रलंबित दिवस). सोडवलेल्या तक्रारी शेवटी दिसतील.",
    "priority.Critical": "अतीव गंभीर",
    "priority.High": "उच्च",
    "priority.Medium": "मध्यम",
    "priority.Low": "कमी",
    "issues.noComplaints": "अजून तक्रारी नाहीत",
    "issues.noImage": "फोटो नाही",

    // Track page
    "track.title": "तक्रार तपासा | CivicWatch",
    "track.heading": "तुमची तक्रार तपासा",
    "track.subtitle": "तक्रार नोंदवल्यानंतर मिळालेला तक्रार आयडी येथे टाका.",
    "track.inputPlaceholder": "उदा. CW-A-2026-12345",
    "track.trackBtn": "तपासा",
    "track.enterId": "कृपया तक्रार आयडी टाका.",
    "track.notFound": "या आयडीची कोणतीही तक्रार सापडली नाही.",
    "track.lookupError": "तक्रार शोधताना अडचण आली. कृपया पुन्हा प्रयत्न करा.",
    "track.complaintId": "तक्रार आयडी:",
    "track.ward": "प्रभाग:",
    "track.status": "स्थिती:",
    "track.daysPending": "प्रलंबित दिवस:",
    "track.daysValue": "{days} दिवस",
    "track.reportedBy": "तक्रार करणारे:",
    "track.person": "व्यक्ती",
    "track.people": "जण",
    "track.historyHeading": "स्थितीचा इतिहास",
    "track.currentStatus": "सध्याची स्थिती",

    // Admin page
    "admin.title": "अ‍ॅडमिन नियंत्रण | CivicWatch",
    "admin.heading": "अधिकारी नियंत्रण पॅनल",
    "admin.addSampleData": "नमुना डेटा जोडा",
    "admin.addingSample": "१५ नमुना तक्रारी जोडल्या जात आहेत...",
    "admin.addedSample": "{count} नमुना तक्रारी जोडल्या गेल्या.",
    "admin.errorSample": "नमुना डेटा जोडताना अडचण आली.",
    "admin.colImage": "फोटो",
    "admin.colComplaintId": "तक्रार आयडी",
    "admin.colIssue": "समस्या",
    "admin.colWard": "प्रभाग",
    "admin.colDate": "तारीख",
    "admin.colPriority": "प्राधान्य",
    "admin.colStatus": "स्थिती",
    "admin.colUpdate": "अपडेट",
    "admin.approvalsHeading": "अधिकारी मंजुरी",
    "admin.colName": "नाव",
    "admin.colEmail": "ईमेल",
    "admin.colDepartment": "विभाग",
    "admin.colEmployeeId": "कर्मचारी आयडी",
    "admin.colPhone": "फोन",
    "admin.colAction": "कृती",
    "admin.approve": "मंजूर करा",
    "admin.reject": "नाकारा",
    "admin.noPendingOfficers": "मंजुरीसाठी कोणताही अधिकारी बाकी नाही.",
    "admin.pendingBadgeOne": "{count} अधिकारी मंजुरीसाठी प्रलंबित",
    "admin.pendingBadgeMany": "{count} अधिकारी मंजुरीसाठी प्रलंबित",

    // Staff login & register page
    "login.title": "कर्मचारी लॉगिन | CivicWatch",
    "login.heading": "कर्मचारी लॉगिन",
    "login.subtitle": "तुमच्या मंजूर खात्याने लॉगिन करा किंवा नवीन अधिकारी म्हणून नोंदणी करा.",
    "login.tabLogin": "लॉगिन",
    "login.tabRegister": "अधिकारी नोंदणी",
    "login.emailLabel": "ईमेल",
    "login.emailPlaceholder": "officer@example.com",
    "login.passwordLabel": "पासवर्ड",
    "login.passwordPlaceholder": "तुमचा पासवर्ड टाका",
    "login.signInBtn": "लॉगिन करा",
    "login.forgotPassword": "पासवर्ड विसरलात का?",
    "login.enterEmailForReset": "कृपया आधी तुमचा ईमेल पत्ता टाका.",
    "login.resetEmailSent": "पासवर्ड रीसेट ईमेल पाठवला आहे. तुमचा इनबॉक्स तपासा.",
    "login.fullNameLabel": "पूर्ण नाव",
    "login.fullNamePlaceholder": "तुमचे पूर्ण नाव लिहा",
    "login.officialEmailLabel": "अधिकृत ईमेल",
    "login.officialEmailPlaceholder": "officer@municipality.gov",
    "login.newPasswordLabel": "पासवर्ड (किमान ६ अक्षरे)",
    "login.newPasswordPlaceholder": "पासवर्ड तयार करा",
    "login.departmentLabel": "विभाग",
    "login.selectDepartment": "विभाग निवडा",
    "login.wardLabel": "प्रभाग",
    "login.employeeIdLabel": "कर्मचारी आयडी",
    "login.employeeIdPlaceholder": "उदा. EMP-1042",
    "login.phoneLabel": "फोन नंबर",
    "login.phonePlaceholder": "उदा. 9876543210",
    "login.registerBtn": "नोंदणी सबमिट करा",
    "login.regSubmitted": "नोंदणी पाठवली आहे. अ‍ॅडमिनने तुमचे खाते मंजूर केल्यावर लॉगिन करता येईल.",
    "login.awaitingApproval": "तुमचे खाते अ‍ॅडमिनच्या मंजुरीसाठी प्रलंबित आहे",
    "login.accountRejected": "तुमचे खाते नाकारण्यात आले आहे",
    "login.noProfile": "कर्मचारी प्रोफाइल सापडले नाही",
    "login.errInvalidCredential": "ईमेल किंवा पासवर्ड चुकीचा आहे",
    "login.errOperationNotAllowed": "Firebase मध्ये Email/Password लॉगिन सुरू केलेले नाही",
    "login.errTooManyRequests": "खूप वेळा प्रयत्न केले, कृपया थोड्या वेळाने प्रयत्न करा",
    "login.errNetwork": "इंटरनेटची समस्या आहे",
    "login.errDefault": "लॉगिनमध्ये अडचण आली",

    // Canonical English Firestore values (display only)
    "issue.Pothole": "खड्डा",
    "issue.Garbage Overflow": "कचरा साचणे",
    "issue.Broken Streetlight": "बंद स्ट्रीटलाइट",
    "issue.Open Manhole": "उघडे मॅनहोल",
    "issue.Water Leakage": "पाणी गळती",

    "status.Reported": "नोंदवले",
    "status.Acknowledged": "स्वीकारले",
    "status.In Progress": "काम सुरू आहे",
    "status.Resolution Submitted": "काम पूर्ण नोंदवले",
    "status.Resolved": "सोडवले",

    "ward.Ward A": "प्रभाग अ",
    "ward.Ward B": "प्रभाग ब",
    "ward.Ward C": "प्रभाग क",

    "dept.Roads & Infrastructure": "रस्ते आणि बांधकाम",
    "dept.Sanitation": "स्वच्छता विभाग",
    "dept.Electrical / Streetlights": "वीज / स्ट्रीटलाइट",
    "dept.Water Supply": "पाणीपुरवठा",
    "dept.Drainage & Sewerage": "गटार आणि सांडपाणी",
    "dept.General": "सामान्य",

    "role.admin": "अ‍ॅडमिन",
    "role.officer": "अधिकारी"
  },

  hi: {
    // Navbar
    "nav.home": "होम",
    "nav.report": "शिकायत दर्ज करें",
    "nav.issues": "शिकायतें देखें",
    "nav.track": "शिकायत ट्रैक करें",
    "nav.admin": "एडमिन",
    "nav.logout": "लॉग आउट",

    // Home page
    "home.title": "CivicWatch | पारदर्शी नागरिक सेवा पोर्टल",
    "home.heroTitle": "नागरिक समस्याओं की पारदर्शी निगरानी",
    "home.heroSubtitle": "अपने इलाके की समस्याएं दर्ज करें, स्थिति ट्रैक करें और समय पर समाधान पाएं।",
    "home.reportBtn": "शिकायत दर्ज करें",
    "home.exploreBtn": "डैशबोर्ड देखें",
    "home.wardOverview": "वार्ड प्रदर्शन अवलोकन",

    // Report page
    "report.title": "शिकायत दर्ज करें | CivicWatch",
    "report.heading": "शिकायत दर्ज करें",
    "report.subtitle": "अपने इलाके की समस्याएं बताकर शहर को बेहतर बनाने में मदद करें।",
    "report.issueTypeLabel": "समस्या का प्रकार",
    "report.selectIssue": "समस्या चुनें",
    "report.wardLabel": "वार्ड / इलाका",
    "report.selectWard": "वार्ड चुनें",
    "report.descLabel": "समस्या का विवरण",
    "report.descPlaceholder": "उदाहरण: मुख्य सड़क के पास कूड़ेदान 3 दिनों से भरे हुए हैं",
    "report.descHint": "यहाँ अपना फोन नंबर या नाम न लिखें।",
    "report.photoLabel": "फोटो अपलोड करें (वैकल्पिक)",
    "report.photoHint": "जमा करने से पहले फोटो अपने आप छोटा कर दिया जाएगा",
    "report.submitBtn": "शिकायत जमा करें",
    "report.success": "शिकायत सफलतापूर्वक दर्ज हो गई!",
    "report.duplicateOne": "यह शिकायत पहले ही दर्ज है। आपकी शिकायत जोड़ दी गई है ({count} व्यक्ति ने यह शिकायत की है)।",
    "report.duplicateMany": "यह शिकायत पहले ही दर्ज है। आपकी शिकायत जोड़ दी गई है ({count} लोगों ने यह शिकायत की है)।",
    "report.error": "शिकायत दर्ज करने में समस्या आई",
    "report.trackLink": "इस शिकायत को ट्रैक करें",

    // Issues page
    "issues.title": "सार्वजनिक डैशबोर्ड | CivicWatch",
    "issues.heading": "हाल ही में दर्ज शिकायतें",
    "issues.wardPerf": "वार्ड प्रदर्शन",
    "issues.idPrefix": "आईडी:",
    "issues.copyId": "आईडी कॉपी करें",
    "issues.copy": "कॉपी करें",
    "issues.copied": "कॉपी हो गया!",
    "issues.ward": "वार्ड:",
    "issues.status": "स्थिति:",
    "issues.pendingDays": "{days} दिनों से लंबित",
    "issues.reportedOne": "{count} व्यक्ति ने यह शिकायत की है",
    "issues.reportedMany": "{count} लोगों ने यह शिकायत की है",
    "issues.priority": "प्राथमिकता:",
    "issues.priorityInfo": "शिकायतें प्राथमिकता के अनुसार दिखाई गई हैं (गंभीरता, रिपोर्ट संख्या और लंबित दिन)। हल की गई शिकायतें अंत में दिखती हैं।",
    "priority.Critical": "अत्यधिक गंभीर",
    "priority.High": "उच्च",
    "priority.Medium": "मध्यम",
    "priority.Low": "कम",
    "issues.noComplaints": "अभी कोई शिकायत नहीं",
    "issues.noImage": "फोटो नहीं",

    // Track page
    "track.title": "शिकायत ट्रैक करें | CivicWatch",
    "track.heading": "अपनी शिकायत ट्रैक करें",
    "track.subtitle": "शिकायत दर्ज करते समय मिली शिकायत आईडी यहाँ लिखें।",
    "track.inputPlaceholder": "जैसे CW-A-2026-12345",
    "track.trackBtn": "ट्रैक करें",
    "track.enterId": "कृपया शिकायत आईडी डालें।",
    "track.notFound": "इस आईडी की कोई शिकायत नहीं मिली।",
    "track.lookupError": "शिकायत खोजने में समस्या आई। कृपया फिर से कोशिश करें।",
    "track.complaintId": "शिकायत आईडी:",
    "track.ward": "वार्ड:",
    "track.status": "स्थिति:",
    "track.daysPending": "लंबित दिन:",
    "track.daysValue": "{days} दिन",
    "track.reportedBy": "शिकायत करने वाले:",
    "track.person": "व्यक्ति",
    "track.people": "लोग",
    "track.historyHeading": "स्थिति का इतिहास",
    "track.currentStatus": "वर्तमान स्थिति",

    // Admin page
    "admin.title": "एडमिन नियंत्रण | CivicWatch",
    "admin.heading": "अधिकारी नियंत्रण पैनल",
    "admin.addSampleData": "सैंपल डेटा जोड़ें",
    "admin.addingSample": "15 सैंपल शिकायतें जोड़ी जा रही हैं...",
    "admin.addedSample": "{count} सैंपल शिकायतें जोड़ दी गईं।",
    "admin.errorSample": "सैंपल डेटा जोड़ने में समस्या आई।",
    "admin.colImage": "फोटो",
    "admin.colComplaintId": "शिकायत आईडी",
    "admin.colIssue": "समस्या",
    "admin.colWard": "वार्ड",
    "admin.colDate": "तारीख",
    "admin.colPriority": "प्राथमिकता",
    "admin.colStatus": "स्थिति",
    "admin.colUpdate": "अपडेट",
    "admin.approvalsHeading": "अधिकारी स्वीकृति",
    "admin.colName": "नाम",
    "admin.colEmail": "ईमेल",
    "admin.colDepartment": "विभाग",
    "admin.colEmployeeId": "कर्मचारी आईडी",
    "admin.colPhone": "फोन",
    "admin.colAction": "कार्रवाई",
    "admin.approve": "मंजूर करें",
    "admin.reject": "अस्वीकार करें",
    "admin.noPendingOfficers": "मंजूरी के लिए कोई अधिकारी लंबित नहीं है।",
    "admin.pendingBadgeOne": "{count} अधिकारी मंजूरी के इंतजार में",
    "admin.pendingBadgeMany": "{count} अधिकारी मंजूरी के इंतजार में",

    // Staff login & register page
    "login.title": "स्टाफ लॉगिन | CivicWatch",
    "login.heading": "स्टाफ लॉगिन",
    "login.subtitle": "अपने स्वीकृत खाते से लॉगिन करें या अधिकारी के रूप में पंजीकरण करें।",
    "login.tabLogin": "लॉगिन",
    "login.tabRegister": "अधिकारी पंजीकरण",
    "login.emailLabel": "ईमेल",
    "login.emailPlaceholder": "officer@example.com",
    "login.passwordLabel": "पासवर्ड",
    "login.passwordPlaceholder": "अपना पासवर्ड डालें",
    "login.signInBtn": "लॉगिन करें",
    "login.forgotPassword": "पासवर्ड भूल गए?",
    "login.enterEmailForReset": "कृपया पहले अपना ईमेल पता दर्ज करें।",
    "login.resetEmailSent": "पासवर्ड रीसेट ईमेल भेज दिया गया है। अपना इनबॉक्स जांचें।",
    "login.fullNameLabel": "पूरा नाम",
    "login.fullNamePlaceholder": "अपना पूरा नाम लिखें",
    "login.officialEmailLabel": "आधिकारिक ईमेल",
    "login.officialEmailPlaceholder": "officer@municipality.gov",
    "login.newPasswordLabel": "पासवर्ड (कम से कम 6 अक्षर)",
    "login.newPasswordPlaceholder": "पासवर्ड बनाएं",
    "login.departmentLabel": "विभाग",
    "login.selectDepartment": "विभाग चुनें",
    "login.wardLabel": "वार्ड",
    "login.employeeIdLabel": "कर्मचारी आईडी",
    "login.employeeIdPlaceholder": "जैसे EMP-1042",
    "login.phoneLabel": "फोन नंबर",
    "login.phonePlaceholder": "जैसे 9876543210",
    "login.registerBtn": "पंजीकरण जमा करें",
    "login.regSubmitted": "पंजीकरण जमा हो गया। एडमिन की मंजूरी के बाद आप लॉगिन कर सकेंगे।",
    "login.awaitingApproval": "आपका खाता एडमिन की मंजूरी का इंतजार कर रहा है",
    "login.accountRejected": "आपका खाता अस्वीकार कर दिया गया है",
    "login.noProfile": "कोई स्टाफ प्रोफाइल नहीं मिली",
    "login.errInvalidCredential": "ईमेल या पासवर्ड गलत है",
    "login.errOperationNotAllowed": "Firebase में Email/Password लॉगिन चालू नहीं है",
    "login.errTooManyRequests": "बहुत अधिक प्रयास हुए, बाद में कोशिश करें",
    "login.errNetwork": "नेटवर्क समस्या है",
    "login.errDefault": "लॉगिन में समस्या आई",

    // Canonical English Firestore values (display only)
    "issue.Pothole": "गड्ढा",
    "issue.Garbage Overflow": "कचरा फैलना",
    "issue.Broken Streetlight": "खराब स्ट्रीटलाइट",
    "issue.Open Manhole": "खुला मैनहोल",
    "issue.Water Leakage": "पानी रिसाव",

    "status.Reported": "दर्ज किया गया",
    "status.Acknowledged": "स्वीकार किया गया",
    "status.In Progress": "काम जारी है",
    "status.Resolution Submitted": "समाधान प्रस्तुत किया गया",
    "status.Resolved": "हल हो गया",

    "ward.Ward A": "वार्ड A",
    "ward.Ward B": "वार्ड B",
    "ward.Ward C": "वार्ड C",

    "dept.Roads & Infrastructure": "सड़क और बुनियादी ढांचा",
    "dept.Sanitation": "स्वच्छता विभाग",
    "dept.Electrical / Streetlights": "बिजली / स्ट्रीटलाइट",
    "dept.Water Supply": "जल आपूर्ति",
    "dept.Drainage & Sewerage": "नाली और सीवरेज",
    "dept.General": "सामान्य",

    "role.admin": "एडमिन",
    "role.officer": "अधिकारी"
  }
};

function getLang() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (SUPPORTED_LANGS.includes(saved)) return saved;
  } catch (_) {
    // Ignore storage errors
  }
  return "en";
}

function getLocale() {
  const lang = getLang();
  if (lang === "mr") return "mr-IN";
  if (lang === "hi") return "hi-IN";
  return "en-IN";
}

function t(key, params) {
  const lang = getLang();
  const dict = dictionaries[lang] || dictionaries.en;
  let text = dict[key];
  if (text === undefined) {
    text = dictionaries.en[key];
  }
  if (text === undefined) {
    text = key;
  }
  if (params && typeof text === "string") {
    return text.replace(/\{(\w+)\}/g, (_, name) =>
      params[name] !== undefined ? String(params[name]) : `{${name}}`
    );
  }
  return text;
}

function tValue(prefix, value) {
  const raw = String(value ?? "");
  if (!raw) return raw;
  const key = `${prefix}.${raw}`;
  const lang = getLang();
  const dict = dictionaries[lang] || dictionaries.en;
  if (dict[key] !== undefined) return dict[key];
  if (dictionaries.en[key] !== undefined) return dictionaries.en[key];
  return raw;
}

function formatDate(timestamp) {
  if (!timestamp || typeof timestamp.toDate !== "function") return "-";
  return timestamp.toDate().toLocaleDateString(getLocale());
}

function formatDateTime(timestamp) {
  if (!timestamp || typeof timestamp.toDate !== "function") return "-";
  return timestamp.toDate().toLocaleString(getLocale());
}

function applyTranslations(root = document) {
  const lang = getLang();
  document.documentElement.lang = lang;

  root.querySelectorAll("[data-i18n]").forEach((el) => {
    const key = el.getAttribute("data-i18n");
    if (key) {
      el.textContent = t(key);
    }
  });

  root.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
    const key = el.getAttribute("data-i18n-placeholder");
    if (key) {
      el.placeholder = t(key);
    }
  });

  document.querySelectorAll(".lang-switcher [data-lang]").forEach((btn) => {
    btn.classList.toggle("active", btn.getAttribute("data-lang") === lang);
  });
}

function setLang(lang) {
  const next = SUPPORTED_LANGS.includes(lang) ? lang : "en";
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch (_) {
    // Ignore storage errors
  }
  applyTranslations();
  window.dispatchEvent(new CustomEvent("languagechange", { detail: { lang: next } }));
}

function initLanguageSwitcher() {
  document.querySelectorAll(".lang-switcher [data-lang]").forEach((btn) => {
    if (btn.dataset.i18nBound === "true") return;
    btn.dataset.i18nBound = "true";
    btn.addEventListener("click", () => {
      setLang(btn.getAttribute("data-lang"));
    });
  });
}

initLanguageSwitcher();
applyTranslations();

export {
  dictionaries,
  t,
  tValue,
  getLang,
  setLang,
  getLocale,
  formatDate,
  formatDateTime,
  applyTranslations
};
