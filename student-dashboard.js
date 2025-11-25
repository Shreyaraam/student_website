// student-dashboard.js

// Import Firebase SDKs
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js";
import { getAuth, signInAnonymously } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import { getFirestore, doc, getDoc, collection, query, where, getDocs } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import { getDatabase, ref, get, query as rtdbQuery, orderByChild, equalTo } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-database.js";

// Firebase config
const firebaseConfig = {
  apiKey: "AIzaSyCA40enAml33tAiF2z2qoPR-AQcm_65KuI",
  authDomain: "smart-attendance-system-1bd2a.firebaseapp.com",
  databaseURL: "https://smart-attendance-system-1bd2a-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "smart-attendance-system-1bd2a",
  storageBucket: "smart-attendance-system-1bd2a.firebasestorage.app",
  messagingSenderId: "333311046363",
  appId: "1:333311046363:web:2314026371b145b433d2fe",
  measurementId: "G-11S5HD988J"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const rtdb = getDatabase(app);

let currentStudentId = null;
let currentStudentNumber = null;
let studentCourses = [];
let chartInstance = null;

// Credit-to-Classes mapping (you can adjust these values)
const CLASSES_PER_CREDIT = {
  1: 15,   // 1 credit = 15 classes per semester
  2: 30,   // 2 credits = 30 classes
  3: 45,   // 3 credits = 45 classes
  4: 60,   // 4 credits = 60 classes
  5: 75    // 5 credits = 75 classes
};

// Sign in anonymously when page loads
let authInitialized = false;

async function initializeAuth() {
  if (authInitialized) return true;
  
  try {
    await signInAnonymously(auth);
    console.log("✅ Anonymous authentication successful");
    authInitialized = true;
    return true;
  } catch (error) {
    console.error("❌ Authentication failed:", error);
    return false;
  }
}

// Function to match attendance with timetable
function matchAttendanceWithTimetable(attendanceDate, attendanceTime, timetableData) {
  try {
    // Get day of week from date
    const dateObj = new Date(attendanceDate);
    const dayOfWeek = dateObj.toLocaleDateString('en-US', { weekday: 'long' });
    
    // Extract HH:MM from time (remove seconds if present)
    // Input might be "10:30:45" or "10:30"
    let timeHHMM = attendanceTime;
    if (attendanceTime && attendanceTime.split(':').length === 3) {
      // Has seconds, extract only HH:MM
      const parts = attendanceTime.split(':');
      timeHHMM = `${parts[0]}:${parts[1]}`;
    }
    
    console.log(`Matching: ${dayOfWeek} at ${timeHHMM} (original: ${attendanceTime})`);
    
    // Find matching timetable entry
    for (const timetable of timetableData) {
      if (timetable.day === dayOfWeek) {
        const startTime = timetable.startTime || "00:00";
        const endTime = timetable.endTime || "23:59";
        
        // Check if attendance time falls within this time slot
        if (timeHHMM >= startTime && timeHHMM < endTime) {
          console.log(`✅ Matched to ${timetable.subjectCode} (${startTime}-${endTime})`);
          return timetable.subjectCode;
        }
      }
    }
    
    console.log(`❌ No match found for ${dayOfWeek} at ${timeHHMM}`);
    return null; // No match found
  } catch (error) {
    console.error("Error matching timetable:", error);
    return null;
  }
}

// Login function
document.getElementById("loginForm").addEventListener("submit", async function(e) {
  e.preventDefault();
  const studentNumber = document.getElementById("usn").value.trim().toUpperCase();
  let dob = document.getElementById("dob").value;
  
  console.log("Original DOB from input:", dob);
  
  let dobFormatted = dob; // YYYY-MM-DD
  let dobAlternate = null;
  
  if (dob.includes('-')) {
    const parts = dob.split('-');
    if (parts[0].length === 4) {
      dobAlternate = `${parts[2]}-${parts[1]}-${parts[0]}`;
    }
  }
  
  console.log("DOB format 1 (YYYY-MM-DD):", dobFormatted);
  console.log("DOB format 2 (DD-MM-YYYY):", dobAlternate);
  const errorMsg = document.getElementById("errorMsg");

  try {
    errorMsg.textContent = "Authenticating...";
    errorMsg.style.color = "blue";
    
    const authSuccess = await initializeAuth();
    if (!authSuccess) {
      errorMsg.textContent = "Authentication failed. Please refresh and try again.";
      errorMsg.style.color = "red";
      return;
    }
    
    errorMsg.textContent = "Logging in...";
    
    console.log("Searching for student:", studentNumber);
    
    const studentsRef = collection(db, "students");
    const q = query(studentsRef, where("studentNumber", "==", studentNumber));
    const querySnapshot = await getDocs(q);
    
    if (!querySnapshot.empty) {
      const studentDoc = querySnapshot.docs[0];
      const studentData = studentDoc.data();
      
      console.log("Student found:", studentData);
      
      if (studentData.dob) {
        console.log("DOB in database:", studentData.dob);
        console.log("Checking DOB match...");
        
        if (studentData.dob !== dobFormatted && studentData.dob !== dobAlternate) {
          errorMsg.textContent = `Invalid Date of Birth! Expected format in DB: ${studentData.dob}`;
          errorMsg.style.color = "red";
          return;
        }
        console.log("DOB matched!");
      } else {
        console.warn("No DOB field found for this student in database.");
        errorMsg.textContent = "Warning: No DOB in database, proceeding anyway...";
        errorMsg.style.color = "orange";
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
      
      currentStudentId = studentDoc.id;
      currentStudentNumber = studentNumber;
      
      document.getElementById("loginPage").classList.add("hidden");
      document.getElementById("dashboard").classList.remove("hidden");
      
      document.getElementById("studentName").textContent = studentData.name || studentNumber;
      document.getElementById("studentUSN").textContent = studentNumber;
      
      await loadStudentCourses(studentDoc.id, studentData);
      
    } else {
      errorMsg.textContent = "Student not found! Please check your USN.";
      errorMsg.style.color = "red";
      console.log("No student found with number:", studentNumber);
    }
  } catch (err) {
    console.error("Login error:", err);
    errorMsg.textContent = "Login failed: " + err.message;
    errorMsg.style.color = "red";
  }
});

// Load student courses from Firebase
async function loadStudentCourses(studentId, studentData) {
  try {
    document.getElementById("loadingMsg").style.display = "block";
    document.getElementById("courseTableContainer").classList.add("hidden");
    document.getElementById("chartContainer").classList.add("hidden");
    
    studentCourses = [];
    
    console.log("Student data:", studentData);
    
    const registeredSubjects = studentData.registeredSubjects || [];
    
    console.log("Registered subjects:", registeredSubjects);
    
    if (registeredSubjects.length === 0) {
      document.getElementById("loadingMsg").textContent = "No courses registered yet. Please contact admin.";
      document.getElementById("loadingMsg").style.color = "orange";
      return;
    }
    
    // Get ALL attendance records for this student from Realtime Database
    const attendanceRef = ref(rtdb, 'attendance');
    const attendanceSnapshot = await get(attendanceRef);
    
    // Get timetable data for matching
    const timetableSnapshot = await getDocs(collection(db, "timetable"));
    const timetableData = [];
    timetableSnapshot.forEach(doc => {
      timetableData.push({ id: doc.id, ...doc.data() });
    });
    
    console.log(`Loaded ${timetableData.length} timetable entries`);
    
    let allAttendanceRecords = [];
    
    if (attendanceSnapshot.exists()) {
      const attendanceData = attendanceSnapshot.val();
      console.log("All attendance data:", attendanceData);
      
      // Filter attendance for current student
      Object.keys(attendanceData).forEach(key => {
        const record = attendanceData[key];
        if (record.studentID === currentStudentNumber) {
          let subjectCode = record.subjectCode || null;
          
          // If no subjectCode, try to match with timetable
          if (!subjectCode && record.date && record.time) {
            subjectCode = matchAttendanceWithTimetable(record.date, record.time, timetableData);
            console.log(`Auto-matched ${record.date} ${record.time} to ${subjectCode}`);
          }
          
          allAttendanceRecords.push({
            date: record.date || "N/A",
            time: record.time || "",
            status: record.status || "present",
            fingerID: record.fingerID,
            subjectCode: subjectCode
          });
        }
      });
      
      console.log(`Found ${allAttendanceRecords.length} total attendance records for this student`);
    }
    
    // Sort all attendance by date
    allAttendanceRecords.sort((a, b) => {
      if (a.date === "N/A" || b.date === "N/A") return 0;
      return new Date(b.date) - new Date(a.date);
    });
    
    // For each registered subject, create a course entry
    for (const subjectCode of registeredSubjects) {
      try {
        console.log("Loading subject:", subjectCode);
        
        const subjectRef = doc(db, "subjects", subjectCode);
        const subjectSnap = await getDoc(subjectRef);
        
        if (subjectSnap.exists()) {
          const subjectData = subjectSnap.data();
          console.log("Subject data for", subjectCode, ":", subjectData);
          
          // Get credits from subject data
          const credits = subjectData.credits || 3; // Default to 3 if not specified
          
          // Calculate total classes based on credits
          const totalClassesForSubject = CLASSES_PER_CREDIT[credits] || (credits * 15);
          
          // Filter attendance records for THIS specific subject
          const subjectAttendance = allAttendanceRecords.filter(record => 
            record.subjectCode === subjectCode
          );
          
          // Count present classes for this subject
          const presentCount = subjectAttendance.filter(r => r.status === "present").length;
          
          // Get custom total classes if set in subject document
          const customTotalClasses = subjectData.totalClasses || null;
          
          studentCourses.push({
            code: subjectCode,
            name: subjectData.name || subjectCode,
            totalClasses: customTotalClasses || totalClassesForSubject,  // Use custom or calculated
            presentCount: presentCount,
            attendanceRecords: subjectAttendance,
            credits: credits,
            department: subjectData.department || "",
            semester: subjectData.semester || ""
          });
          
          console.log(`Added course: ${subjectCode} - ${credits} credits, ${totalClassesForSubject} total classes, ${presentCount} attended`);
        } else {
          console.log("Subject document not found:", subjectCode);
        }
      } catch (subErr) {
        console.error(`Error loading subject ${subjectCode}:`, subErr);
      }
    }
    
    document.getElementById("loadingMsg").style.display = "none";
    
    console.log("Total courses loaded:", studentCourses.length);
    
    if (studentCourses.length === 0) {
      document.getElementById("loadingMsg").textContent = "Courses registered but details not available. Please contact admin.";
      document.getElementById("loadingMsg").style.display = "block";
      document.getElementById("loadingMsg").style.color = "orange";
    } else {
      displayCourses();
      renderChart();
      document.getElementById("courseTableContainer").classList.remove("hidden");
      document.getElementById("chartContainer").classList.remove("hidden");
    }
    
  } catch (err) {
    console.error("Error loading courses:", err);
    document.getElementById("loadingMsg").textContent = "Error loading courses: " + err.message;
    document.getElementById("loadingMsg").style.color = "red";
  }
}

// Display courses in table
function displayCourses() {
  const table = document.getElementById("courseTable");
  table.innerHTML = "";
  
  studentCourses.forEach(course => {
    const percentage = course.totalClasses > 0 
      ? ((course.presentCount / course.totalClasses) * 100).toFixed(1)
      : 0;
    const percentageClass = percentage < 75 ? 'low-attendance' : 'good-attendance';
    
    const row = document.createElement("tr");
    row.innerHTML = `
      <td><strong>${course.code}</strong><br><small>${course.credits} Credits</small></td>
      <td>${course.name}</td>
      <td><button class="attendance-btn" data-course="${course.code}">View Details</button></td>
      <td><span class="${percentageClass}">${percentage}%</span><br><small>(${course.presentCount}/${course.totalClasses} classes)</small></td>
    `;
    table.appendChild(row);
  });
  
  document.querySelectorAll(".attendance-btn").forEach(btn => {
    btn.addEventListener("click", function() {
      showAttendance(this.dataset.course);
    });
  });
}

// Show attendance modal
function showAttendance(courseCode) {
  const course = studentCourses.find(c => c.code === courseCode);
  if (!course) return;
  
  document.getElementById("modalCourse").textContent = `${course.name} (${course.code})`;
  const list = document.getElementById("attendanceList");
  list.innerHTML = "";
  
  const attendedClasses = course.attendanceRecords.length;
  const totalClasses = course.totalClasses;
  const remainingClasses = totalClasses - attendedClasses;
  const currentPercentage = totalClasses > 0 ? ((course.presentCount / totalClasses) * 100).toFixed(1) : 0;
  
  // Calculate classes needed for 75%
  const classesNeededFor75 = Math.max(0, Math.ceil((0.75 * totalClasses) - course.presentCount));
  
  if (attendedClasses === 0) {
    list.innerHTML = `<li style='color: #888;'>No attendance records found yet.</li>
      <li style='background: #fef3c7; padding: 12px; margin-top: 10px;'>
        <strong>Course Info:</strong><br>
        Credits: ${course.credits}<br>
        Total Classes: ${totalClasses}<br>
        Classes Conducted So Far: 0<br>
        Remaining Classes: ${remainingClasses}
      </li>`;
  } else {
    // Add summary at top
    list.innerHTML = `<li style='background: #e0f2fe; font-weight: bold; border-left: 4px solid #0284c7; padding: 12px;'>
      <div style='font-size: 16px; margin-bottom: 5px;'>📊 Attendance Summary for ${course.code}</div>
      <div>Present: ${course.presentCount} / ${attendedClasses} classes conducted</div>
      <div>Current Attendance: ${currentPercentage}%</div>
      <div>Total Classes in Semester: ${totalClasses}</div>
      <div>Remaining Classes: ${remainingClasses}</div>
      <div style='color: ${currentPercentage >= 75 ? '#16a34a' : '#dc2626'}; margin-top: 5px;'>
        ${currentPercentage >= 75 
          ? '✅ You meet the 75% requirement!' 
          : `⚠️ You need ${classesNeededFor75} more present classes to reach 75%`}
      </div>
    </li>`;
    
    // Show recent 20 records
    const recentRecords = course.attendanceRecords.slice(0, 20);
    
    recentRecords.forEach(record => {
      const statusClass = record.status === "present" ? "present" : "absent";
      const statusText = record.status.charAt(0).toUpperCase() + record.status.slice(1);
      const icon = record.status === "present" ? "✓" : "✗";
      const timeStr = record.time ? ` at ${record.time}` : "";
      list.innerHTML += `<li><span class="${statusClass}">${icon} ${record.date}${timeStr}: ${statusText}</span></li>`;
    });
    
    if (course.attendanceRecords.length > 20) {
      list.innerHTML += `<li style='color: #888; font-style: italic;'>... and ${course.attendanceRecords.length - 20} more records</li>`;
    }
  }
  
  document.getElementById("attendanceModal").classList.remove("hidden");
}

// Close modal
document.getElementById("closeModal").onclick = function() {
  document.getElementById("attendanceModal").classList.add("hidden");
};

// Render Attendance Chart
function renderChart() {
  const ctx = document.getElementById("attendanceChart").getContext("2d");
  
  if (chartInstance) {
    chartInstance.destroy();
  }
  
  const labels = studentCourses.map(c => `${c.code}\n(${c.credits} cr)`);
  const data = studentCourses.map(c => {
    return c.totalClasses > 0 
      ? ((c.presentCount / c.totalClasses) * 100).toFixed(1)
      : 0;
  });
  
  chartInstance = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: labels,
      datasets: [{
        label: 'Attendance %',
        data: data,
        backgroundColor: data.map(p => {
          if (p < 75) return 'rgba(239,68,68,0.8)';
          if (p < 85) return 'rgba(251,191,36,0.8)';
          return 'rgba(34,197,94,0.8)';
        }),
        borderColor: data.map(p => {
          if (p < 75) return 'rgba(239,68,68,1)';
          if (p < 85) return 'rgba(251,191,36,1)';
          return 'rgba(34,197,94,1)';
        }),
        borderWidth: 2
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: true,
      scales: {
        y: {
          beginAtZero: true,
          max: 100,
          title: { display: true, text: "Attendance Percentage" }
        }
      },
      plugins: {
        legend: {
          display: true
        },
        tooltip: {
          callbacks: {
            label: function(context) {
              const course = studentCourses[context.dataIndex];
              return [
                `${context.parsed.y}% attendance`,
                `${course.presentCount}/${course.totalClasses} total classes`,
                `${course.credits} credits`
              ];
            }
          }
        }
      }
    }
  });
}

// Logout function
document.getElementById("logoutBtn").addEventListener("click", function() {
  currentStudentId = null;
  currentStudentNumber = null;
  studentCourses = [];
  if (chartInstance) {
    chartInstance.destroy();
    chartInstance = null;
  }
  
  document.getElementById("dashboard").classList.add("hidden");
  document.getElementById("loginPage").classList.remove("hidden");
  document.getElementById("loginForm").reset();
  document.getElementById("errorMsg").textContent = "";
});