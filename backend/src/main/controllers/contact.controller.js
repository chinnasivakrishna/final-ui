const fs = require('fs');
const path = require('path');
const config = require('../../config');
const { pool } = require('../../resources/connection');
const logger = require('../../utils/logger');

async function ensureContactTable() {
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS tb_web_contact (
        id INT AUTO_INCREMENT PRIMARY KEY,
        org_code VARCHAR(100) NULL,
        request_type VARCHAR(50) DEFAULT 'inquiry',
        full_name VARCHAR(255) NULL,
        email VARCHAR(255) NULL,
        phone VARCHAR(100) NULL,
        subject VARCHAR(255) NULL,
        message TEXT NULL,
        metadata_json LONGTEXT NULL,
        resume_url VARCHAR(500) NULL,
        status VARCHAR(50) DEFAULT 'new',
        is_read TINYINT(1) DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);
    try { await pool.query(`ALTER TABLE tb_web_contact ADD COLUMN metadata_json LONGTEXT NULL AFTER message`); } catch (e) {}
  } catch (e) {}
}

class ContactController {
  async submitContact(req, res) {
    try {
      const {
        name,
        fullName,
        full_name,
        email,
        phone,
        subject,
        message = '',
        interest,
        interests,
        requestType = 'contact_us',
        sourcePage,
        centerName,
        preferredDate,
        preferredTime,
      } = req.body;

      const contactName = full_name || fullName || name || 'Website Visitor';
      const normalizedType = String(requestType || 'contact_us').toLowerCase();
      const interestList = Array.isArray(interests)
        ? interests
        : (interest ? String(interest).split(',').map((s) => s.trim()).filter(Boolean) : []);

      let resolvedSubject = subject;
      if (!resolvedSubject) {
        if (normalizedType === 'visit_booking') {
          resolvedSubject = centerName ? `Experience Center Visit: ${centerName}` : 'Experience Center Visit Booking';
        } else if (normalizedType === 'quick_quote' || normalizedType === 'get_a_quote') {
          resolvedSubject = 'Quick Quote / Enquiry';
        } else {
          resolvedSubject = sourcePage ? `Contact Us (${sourcePage})` : 'Contact Us Inquiry';
        }
      }

      const metadata = {
        formType: normalizedType,
        sourcePage: sourcePage || (normalizedType === 'visit_booking' ? 'Experience Center Page' : normalizedType === 'quick_quote' ? 'Quick Quote Modal' : 'Contact Page'),
        interests: interestList,
        ...(centerName ? { centerName } : {}),
        ...(preferredDate ? { preferredDate } : {}),
        ...(preferredTime ? { preferredTime } : {}),
        rawMessage: message || '',
      };

      const msgParts = [];
      if (centerName) msgParts.push(`Center: ${centerName}`);
      if (preferredDate) msgParts.push(`Preferred Date: ${preferredDate}`);
      if (preferredTime) msgParts.push(`Preferred Time: ${preferredTime}`);
      if (interestList.length > 0) msgParts.push(`Product Interests: ${interestList.join(', ')}`);
      if (message) msgParts.push(message);
      const contactMsg = msgParts.join('\n');

      await ensureContactTable();

      const [result] = await pool.query(
        `INSERT INTO tb_web_contact (org_code, request_type, full_name, email, phone, subject, message, metadata_json, status, is_read)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'new', 0)`,
        [config.orgCode, normalizedType, contactName, email || null, phone || null, resolvedSubject, contactMsg, JSON.stringify(metadata)]
      );

      return res.status(201).json({
        success: true,
        message: 'Your inquiry has been received. Our team will contact you shortly.',
        id: result.insertId,
      });
    } catch (err) {
      logger.error('Failed to submit contact:', err.message);
      return res.status(500).json({
        success: false,
        message: 'Failed to submit contact inquiry. Please try again.',
      });
    }
  }

  async uploadResume(req, res) {
    try {
      const { fileName, base64Data } = req.body || {};
      if (!fileName || !base64Data) {
        return res.status(400).json({ success: false, message: 'Resume file is required.' });
      }
      const cleanBaseName = String(fileName)
        .replace(/[^a-zA-Z0-9._-]/g, '_')
        .replace(/_{2,}/g, '_');
      const ext = path.extname(cleanBaseName).toLowerCase();
      if (!['.pdf', '.doc', '.docx'].includes(ext)) {
        return res.status(400).json({ success: false, message: 'Only PDF, DOC, or DOCX files are allowed.' });
      }
      const base64Payload = String(base64Data).includes(',')
        ? String(base64Data).split(',')[1]
        : String(base64Data);
      const buffer = Buffer.from(base64Payload, 'base64');
      if (buffer.length > 5 * 1024 * 1024) {
        return res.status(400).json({ success: false, message: 'Resume file exceeds 5MB limit.' });
      }

      const uniqueName = `${Date.now()}-${Math.round(Math.random() * 1e6)}-${cleanBaseName}`;
      const targetDirs = [config.uploads.sharedDir, config.uploads.localDir].filter(Boolean);
      const savedDir = targetDirs[0];
      if (!savedDir) {
        return res.status(500).json({ success: false, message: 'Uploads directory not configured.' });
      }
      for (const dir of targetDirs) {
        try {
          const resumeDir = path.join(dir, 'resumes');
          if (!fs.existsSync(resumeDir)) fs.mkdirSync(resumeDir, { recursive: true });
          fs.writeFileSync(path.join(resumeDir, uniqueName), buffer);
        } catch (dirErr) {
          logger.warn('[uploadResume] Write warning for dir', dir, dirErr.message);
        }
      }

      return res.status(200).json({
        success: true,
        resumeUrl: `/uploads/resumes/${uniqueName}`,
        fileName: cleanBaseName,
      });
    } catch (err) {
      logger.error('[ContactController.uploadResume] Error:', err.message);
      return res.status(500).json({ success: false, message: 'Failed to upload resume.' });
    }
  }

  async submitJobApplication(req, res) {
    try {
      const {
        jobTitle,
        title,
        firstName,
        lastName,
        name,
        fullName,
        full_name,
        email,
        emailAddress,
        phone,
        phoneNumber,
        currentLocation,
        permanentLocation,
        preferredLocation,
        highestQualification,
        experienceType,
        totalExperience,
        totalWorkExperience,
        relevantExperience,
        currentLastCompany,
        currentSalary,
        expectedSalary,
        joiningAvailability,
        noticePeriod,
        stepMessage,
        portfolioUrl,
        resumeUrl,
        resume_url,
        resumeFileName,
        coverLetter,
        additionalMessage,
      } = req.body;

      const candidateName = full_name || fullName || name || `${firstName || ''} ${lastName || ''}`.trim() || 'Candidate';
      const candidateEmail = emailAddress || email || null;
      const candidatePhone = phoneNumber || phone || null;
      const role = jobTitle || title || 'Open Position';
      const subject = `Job Application: ${role}`;
      const totalExp = totalWorkExperience || totalExperience || 'Not specified';
      const permLoc = permanentLocation || preferredLocation || 'Not specified';
      const cover = additionalMessage || stepMessage || coverLetter || '';

      const metadata = {
        formType: 'job_application',
        sourcePage: 'Careers Page',
        appliedPosition: role,
        personal: {
          fullName: candidateName,
          phone: candidatePhone || '',
          email: candidateEmail || '',
          currentLocation: currentLocation || '',
          permanentLocation: permLoc !== 'Not specified' ? permLoc : '',
        },
        experience: {
          highestQualification: highestQualification || '',
          experienceType: experienceType || '',
          totalWorkExperience: totalExp !== 'Not specified' ? totalExp : '',
          relevantExperience: relevantExperience || '',
          currentLastCompany: currentLastCompany || '',
        },
        compensation: {
          joiningAvailability: joiningAvailability || '',
          noticePeriod: noticePeriod || '',
          currentSalary: currentSalary || '',
          expectedSalary: expectedSalary || '',
          stepMessage: stepMessage || '',
        },
        documents: {
          portfolioUrl: portfolioUrl || '',
          resumeFileName: resumeFileName || '',
          resumeUrl: resumeUrl || resume_url || '',
          additionalMessage: additionalMessage || coverLetter || '',
        },
      };

      const details = [
        `Position: ${role}`,
        `Qualification: ${highestQualification || 'Not specified'}`,
        `Experience: ${experienceType || ''} (${totalExp})`,
        currentLastCompany ? `Company: ${currentLastCompany}` : '',
        `Current Location: ${currentLocation || 'Not specified'}`,
        `Permanent Location: ${permLoc}`,
        `Current CTC: ${currentSalary || 'Not specified'} | Expected CTC: ${expectedSalary || 'Not specified'}`,
        `Availability: ${joiningAvailability || 'Immediate'} | Notice Period: ${noticePeriod || 'Immediate'}`,
        portfolioUrl ? `Portfolio/LinkedIn: ${portfolioUrl}` : '',
        resumeFileName ? `Resume File: ${resumeFileName}` : '',
        cover ? `Message:\n${cover}` : '',
      ].filter(Boolean).join('\n');

      await ensureContactTable();

      const [result] = await pool.query(
        `INSERT INTO tb_web_contact (org_code, request_type, full_name, email, phone, subject, message, metadata_json, resume_url, status, is_read)
         VALUES (?, 'job_application', ?, ?, ?, ?, ?, ?, ?, 'new', 0)`,
        [config.orgCode, candidateName, candidateEmail, candidatePhone, subject, details, JSON.stringify(metadata), resumeUrl || resume_url || null]
      );

      return res.status(201).json({
        success: true,
        message: 'Your application has been submitted successfully!',
        id: result.insertId,
      });
    } catch (err) {
      logger.error('Failed to submit job application:', err.message);
      return res.status(500).json({
        success: false,
        message: 'Failed to submit job application. Please try again.',
      });
    }
  }
}

module.exports = new ContactController();
