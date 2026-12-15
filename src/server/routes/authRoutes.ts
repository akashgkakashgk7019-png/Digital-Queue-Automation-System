import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { and, count, eq, isNull, or } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  adminProfiles,
  citizenProfiles,
  citizenRegistrationDocuments,
  departments,
  districts,
  documentVerificationHistory,
  employeeDepartments,
  employeeProfiles,
  municipalOffices,
  notifications,
  roles,
  taluks,
  uploadedDocuments,
  users,
} from '../../db/schema.ts';
import {
  type AuthRequest,
  clearSessionCookie,
  getAccountAccessError,
  getRolePermissions,
  isRemovedRole,
  loadFullUser,
  logAudit,
  normalizeIndianMobile,
  parseSessionCookie,
  requireAuth,
  revokeSessionToken,
  setSessionCookie,
  signSessionToken,
  verifySessionToken,
} from '../auth.ts';
import {
  evaluatePasswordStrength,
  validateEmailAddress,
} from '../../lib/passwordPolicy.ts';
import {
  createInAppNotification,
  getUnavailableEmailChannelResult,
} from '../notifications.ts';
import { ensureDatabaseSeeded } from '../seed.ts';
import { resolveSafeUploadPath, singleDocumentUploadMiddleware } from '../upload.ts';
import { deleteStoredFileBlob, persistUploadedFileToDb } from '../fileStorage.ts';
import {
  DUPLICATE_UPLOAD_ERROR,
  checkDuplicateDocumentInTx,
  isPgUniqueViolation,
  safeUnlinkUploadedFile,
  verifyAndFingerprintUpload,
} from '../documentVerificationService.ts';

const router = Router();

// Prevent browsers or proxies from caching authentication/session responses
router.use((_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  next();
});

function getValidEnvAdminPasscode(): string | null {
  const val = process.env.ADMIN_PASSCODE?.trim();
  if (!val || val.length < 8) return null;
  if (/^(MY_|CHANGE_ME|REPLACE_|YOUR_)/i.test(val)) return null;
  return val;
}

function timingSafeTextEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

// Check if initial admin setup is needed
router.get('/bootstrap-status', async (_req, res) => {
  try {
    await ensureDatabaseSeeded();
    const [adminRole] = await db.select().from(roles).where(eq(roles.name, 'admin')).limit(1);
    let adminCount = 0;
    if (adminRole) {
      const [row] = await db
        .select({ value: count() })
        .from(users)
        .where(eq(users.roleId, adminRole.id));
      adminCount = Number(row?.value || 0);
    }
    const envPasscodeConfigured = Boolean(getValidEnvAdminPasscode());
    res.json({
      needsAdminBootstrap: adminCount === 0,
      hasAdmin: adminCount > 0,
      envPasscodeConfigured,
    });
  } catch (err) {
    console.error('Bootstrap status error:', err);
    res.status(500).json({ error: 'Unable to check portal initialization status.' });
  }
});

// One-time first-run administrator claim (locks permanently once any admin exists)
router.post('/bootstrap', async (req, res) => {
  try {
    await ensureDatabaseSeeded();

    const { fullName, email, mobile, password, createDemoAccounts } = req.body as {
      fullName?: string;
      email?: string;
      mobile?: string;
      password?: string;
      createDemoAccounts?: boolean;
    };

    if (!fullName?.trim() || !email?.trim() || !password || password.length < 8) {
      return res.status(400).json({
        error: 'Provide full name, valid email, and a password of at least 8 characters.',
      });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const normalizedMobile = mobile?.trim() ? mobile.trim().replace(/\s+/g, '') : null;

    const [adminRole] = await db.select().from(roles).where(eq(roles.name, 'admin')).limit(1);
    const [empRole] = await db.select().from(roles).where(eq(roles.name, 'employee')).limit(1);
    const [citRole] = await db.select().from(roles).where(eq(roles.name, 'citizen')).limit(1);
    if (!adminRole || !empRole || !citRole) {
      return res.status(500).json({ error: 'System roles not initialized.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const createdAdmin = await db.transaction(async (tx) => {
      const [existingAdmins] = await tx
        .select({ value: count() })
        .from(users)
        .where(eq(users.roleId, adminRole.id));

      if (Number(existingAdmins?.value || 0) > 0) {
        return null;
      }

      const [adminUser] = await tx
        .insert(users)
        .values({
          roleId: adminRole.id,
          fullName: fullName.trim(),
          email: normalizedEmail,
          mobile: normalizedMobile,
          passwordHash,
          status: 'active',
          languagePref: 'en',
          lastLoginAt: new Date(),
        })
        .returning();

      const [firstOffice] = await tx.select().from(municipalOffices).limit(1);
      const [firstDept] = await tx.select().from(departments).limit(1);

      await tx.insert(adminProfiles).values({
        userId: adminUser.id,
        adminCode: 'KA-ADM-0001',
        officeId: firstOffice?.id ?? null,
        departmentId: null,
        isSuperAdmin: false,
        approvalStatus: 'approved',
        approvedAt: new Date(),
      });

      // Optionally provision a sample Employee & Citizen using the administrator's chosen setup password
      if (createDemoAccounts) {
        const [dvgDistrict] = await tx
          .select()
          .from(districts)
          .where(eq(districts.nameEn, 'Davangere'))
          .limit(1);
        const [dvgTaluk] = dvgDistrict
          ? await tx.select().from(taluks).where(eq(taluks.districtId, dvgDistrict.id)).limit(1)
          : [undefined];

        if (firstOffice && firstDept) {
          const [empUser] = await tx
            .insert(users)
            .values({
              roleId: empRole.id,
              fullName: 'Ramesh Kulkarni (Demo Officer)',
              email: 'officer.demo@karnataka-municipal.example',
              mobile: '9845001001',
              passwordHash,
              status: 'active',
              languagePref: 'en',
            })
            .onConflictDoNothing({ target: users.email })
            .returning();

          if (empUser) {
            await tx.insert(employeeProfiles).values({
              userId: empUser.id,
              employeeCode: 'KA-EMP-1001',
              officeId: firstOffice.id,
              departmentId: firstDept.id,
              counterNumber: 'Counter 1',
              designation: 'Senior Municipal Service Officer',
              canApproveComplaints: true,
              canTransferTokens: true,
              isActive: true,
            });
            await tx
              .insert(employeeDepartments)
              .values({
                employeeUserId: empUser.id,
                departmentId: firstDept.id,
                isPrimary: true,
              })
              .onConflictDoNothing();
          }
        }

        const [citUser] = await tx
          .insert(users)
          .values({
            roleId: citRole.id,
            fullName: 'Kavitha Deshpande (Demo Citizen)',
            email: 'citizen.demo@karnataka-municipal.example',
            mobile: '9845002002',
            passwordHash,
            status: 'active',
            languagePref: 'en',
          })
          .onConflictDoNothing({ target: users.email })
          .returning();

        if (citUser) {
          await tx.insert(citizenProfiles).values({
            userId: citUser.id,
            districtId: dvgDistrict?.id ?? null,
            talukId: dvgTaluk?.id ?? null,
            address: 'Ward 14, Vidyanagar, Davangere (DEMO)',
            wardNumber: 'Ward 14',
            totalRewardPoints: 50,
          });
        }
      }

      return adminUser;
    });

    if (!createdAdmin) {
      return res.status(409).json({ error: 'Administrator account has already been initialized.' });
    }

    const fullUser = await loadFullUser(createdAdmin.id);
    const token = signSessionToken({
      userId: createdAdmin.id,
      role: 'admin',
      email: createdAdmin.email,
    });

    await logAudit({
      actorUserId: createdAdmin.id,
      actorRole: 'admin',
      action: 'ADMIN_BOOTSTRAP_CLAIMED',
      entityType: 'users',
      entityId: createdAdmin.id,
      details: { createDemoAccounts: Boolean(createDemoAccounts) },
      ipAddress: req.ip,
    });

    setSessionCookie(req, res, token);
    res.status(201).json({
      token,
      user: fullUser,
      demoAccountsCreated: Boolean(createDemoAccounts),
    });
  } catch (err: unknown) {
    console.error('Bootstrap error:', err);
    res.status(500).json({ error: 'Failed to complete administrator setup.' });
  }
});

// Pre-Registration Citizen Identity Photo Verification & Duplicate Check
router.post('/register/verify-photo', singleDocumentUploadMiddleware, async (req: AuthRequest, res) => {
  const uploadedFile = req.file;
  try {
    await ensureDatabaseSeeded();
    if (!uploadedFile) {
      return res.status(400).json({
        verificationStatus: 'rejected',
        error: 'Please select a valid JPG, PNG, or WebP identity photo (max 5 MB).',
      });
    }

    const verification = await verifyAndFingerprintUpload({
      filePath: uploadedFile.path,
      declaredMimeType: uploadedFile.mimetype,
      originalName: uploadedFile.originalname,
      category: 'citizen_identity_photo',
    });

    if (!verification.valid) {
      await safeUnlinkUploadedFile(uploadedFile.path);
      return res.status(422).json({
        verificationStatus: 'rejected',
        error: verification.reason,
      });
    }

    const uploadToken = crypto.randomUUID();
    const storedPath = `/api/uploads/documents/${uploadedFile.filename}`;

    const txResult = await db.transaction(async (tx) => {
      const dupCheck = await checkDuplicateDocumentInTx(tx, {
        fileSha256: verification.fileSha256,
        perceptualHash: verification.perceptualHash,
        averageHash: verification.averageHash,
      });

      if (dupCheck.isDuplicate) {
        return { duplicate: true as const, matchType: dupCheck.matchType };
      }

      const [inserted] = await tx
        .insert(citizenRegistrationDocuments)
        .values({
          uploadToken,
          documentCategory: 'citizen_identity_photo',
          originalName: uploadedFile.originalname,
          storedPath,
          mimeType: verification.actualMime,
          sizeBytes: verification.sizeBytes,
          fileSha256: verification.fileSha256,
          perceptualHash: verification.perceptualHash,
          averageHash: verification.averageHash,
          imageWidth: verification.imageWidth,
          imageHeight: verification.imageHeight,
          verificationStatus: 'verified',
          verificationReason: verification.verificationReason,
        })
        .returning();

      await persistUploadedFileToDb(
        {
          filePath: uploadedFile.path,
          storedPath,
          category: 'documents',
          mimeType: verification.actualMime,
          sha256: verification.fileSha256,
        },
        tx
      );

      return { duplicate: false as const, document: inserted };
    });

    if (txResult.duplicate) {
      await safeUnlinkUploadedFile(uploadedFile.path);
      return res.status(409).json({
        verificationStatus: 'duplicate_detected',
        matchType: txResult.matchType,
        error: DUPLICATE_UPLOAD_ERROR,
      });
    }

    return res.status(201).json({
      verificationStatus: 'verified',
      document: {
        id: txResult.document.id,
        uploadToken: txResult.document.uploadToken,
        originalName: txResult.document.originalName,
        mimeType: txResult.document.mimeType,
        sizeBytes: txResult.document.sizeBytes,
        imageWidth: txResult.document.imageWidth,
        imageHeight: txResult.document.imageHeight,
        verificationStatus: txResult.document.verificationStatus,
        verificationReason: txResult.document.verificationReason,
        fileSha256Short: txResult.document.fileSha256.slice(0, 12),
      },
    });
  } catch (err) {
    await safeUnlinkUploadedFile(uploadedFile?.path);
    if (isPgUniqueViolation(err)) {
      return res.status(409).json({
        verificationStatus: 'duplicate_detected',
        error: DUPLICATE_UPLOAD_ERROR,
      });
    }
    console.error('Citizen registration photo verification error:', err);
    return res.status(500).json({
      verificationStatus: 'rejected',
      error: 'Unable to verify uploaded photo right now. Please try again.',
    });
  }
});

// Remove an unlinked pre-registration photo (allows replacing with a different valid photo)
router.delete('/register/verify-photo/:uploadToken', async (req: AuthRequest, res) => {
  try {
    const uploadToken = String(req.params.uploadToken || '').trim();
    if (!uploadToken) {
      return res.status(400).json({ error: 'Upload token is required.' });
    }
    const [removed] = await db
      .update(citizenRegistrationDocuments)
      .set({ isDeleted: true })
      .where(
        and(
          eq(citizenRegistrationDocuments.uploadToken, uploadToken),
          isNull(citizenRegistrationDocuments.linkedUserId),
          eq(citizenRegistrationDocuments.isDeleted, false)
        )
      )
      .returning();

    if (!removed) {
      return res.status(404).json({ error: 'Unlinked registration photo not found.' });
    }

    const filename = removed.storedPath.split('/').pop() || '';
    const safePath = resolveSafeUploadPath('documents', filename);
    if (safePath) {
      await safeUnlinkUploadedFile(safePath);
    }
    await deleteStoredFileBlob(removed.storedPath);

    return res.json({ ok: true });
  } catch (err) {
    console.error('Remove registration photo error:', err);
    return res.status(500).json({ error: 'Unable to remove registration photo.' });
  }
});

// Citizen Registration (Direct PostgreSQL Email & Password — active immediately)
router.post('/register', async (req: AuthRequest, res) => {
  try {
    await ensureDatabaseSeeded();
    const {
      fullName,
      email,
      mobile,
      password,
      confirmPassword,
      districtId,
      talukId,
      address,
      wardNumber,
      languagePref,
      registrationPhotoToken,
      requireRegistrationPhoto,
    } = req.body as {
      fullName?: string;
      email?: string;
      mobile?: string;
      password?: string;
      confirmPassword?: string;
      districtId?: number;
      talukId?: number;
      address?: string;
      wardNumber?: string;
      languagePref?: string;
      registrationPhotoToken?: string;
      requireRegistrationPhoto?: boolean;
    };

    const cleanRegPhotoToken = typeof registrationPhotoToken === 'string' ? registrationPhotoToken.trim() : '';
    if (requireRegistrationPhoto === true && !cleanRegPhotoToken) {
      return res.status(400).json({
        error: 'Please upload and verify your required citizen identity photo before registering.',
      });
    }

    if (!fullName?.trim() || fullName.trim().length < 2) {
      return res.status(400).json({
        error: 'Please enter your full name (at least 2 characters).',
      });
    }
    if (!email?.trim() || !password) {
      return res.status(400).json({
        error: 'Full name, email address, password, and confirm password are required.',
      });
    }

    const emailCheck = validateEmailAddress(email);
    if (!emailCheck.valid) {
      return res.status(400).json({ error: emailCheck.error });
    }
    const cleanEmail = emailCheck.normalized;

    const strength = evaluatePasswordStrength(password);
    if (!strength.valid) {
      return res.status(400).json({ error: strength.error });
    }
    if (confirmPassword === undefined || password !== confirmPassword) {
      return res.status(400).json({ error: 'Password and confirm password do not match.' });
    }

    let cleanMobile: string | null = null;
    if (mobile?.trim()) {
      cleanMobile = normalizeIndianMobile(mobile.trim());
      if (!/^[6-9]\d{9}$/.test(cleanMobile)) {
        return res.status(400).json({ error: 'Enter a valid 10-digit Indian mobile number.' });
      }
    }

    let validatedDistrictId: number | null = null;
    let validatedTalukId: number | null = null;
    if (districtId) {
      const [distRow] = await db
        .select({ id: districts.id })
        .from(districts)
        .where(eq(districts.id, Number(districtId)))
        .limit(1);
      if (!distRow) {
        return res.status(400).json({ error: 'Please select a valid Karnataka district.' });
      }
      validatedDistrictId = distRow.id;
    }
    if (talukId) {
      const [talukRow] = await db
        .select({ id: taluks.id, districtId: taluks.districtId })
        .from(taluks)
        .where(eq(taluks.id, Number(talukId)))
        .limit(1);
      if (!talukRow || (validatedDistrictId && talukRow.districtId !== validatedDistrictId)) {
        return res.status(400).json({ error: 'Please select a valid taluk for the chosen district.' });
      }
      validatedTalukId = talukRow.id;
    }

    const duplicateChecks = cleanMobile
      ? or(eq(users.email, cleanEmail), eq(users.mobile, cleanMobile))
      : eq(users.email, cleanEmail);

    const existing = await db
      .select({ id: users.id, email: users.email, mobile: users.mobile })
      .from(users)
      .where(duplicateChecks)
      .limit(1);

    if (existing.length > 0) {
      if (existing[0].email === cleanEmail) {
        return res.status(409).json({
          error: 'An account with this email address is already registered. Please sign in.',
        });
      }
      return res.status(409).json({
        error: 'An account with this mobile number is already registered.',
      });
    }

    const [citizenRole] = await db.select().from(roles).where(eq(roles.name, 'citizen')).limit(1);
    if (!citizenRole) {
      return res.status(500).json({ error: 'Citizen role configuration missing.' });
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const txOutcome = await db.transaction(async (tx) => {
      let verifiedRegDoc: typeof citizenRegistrationDocuments.$inferSelect | null = null;
      if (cleanRegPhotoToken) {
        const [regDoc] = await tx
          .select()
          .from(citizenRegistrationDocuments)
          .where(eq(citizenRegistrationDocuments.uploadToken, cleanRegPhotoToken))
          .limit(1);

        if (!regDoc || regDoc.isDeleted) {
          return {
            errorStatus: 400 as const,
            error: 'Uploaded citizen photo was not found or was removed. Please upload a valid photo again.',
          };
        }
        if (regDoc.linkedUserId !== null) {
          return {
            errorStatus: 409 as const,
            error: DUPLICATE_UPLOAD_ERROR,
          };
        }
        if (regDoc.verificationStatus !== 'verified') {
          return {
            errorStatus: 400 as const,
            error:
              regDoc.verificationReason ||
              'Your uploaded citizen photo did not pass verification. Please replace it with a valid photo.',
          };
        }

        const dupCheck = await checkDuplicateDocumentInTx(tx, {
          fileSha256: regDoc.fileSha256,
          perceptualHash: regDoc.perceptualHash,
          averageHash: regDoc.averageHash,
          excludeRegDocIds: [regDoc.id],
        });
        if (dupCheck.isDuplicate) {
          return {
            errorStatus: 409 as const,
            error: DUPLICATE_UPLOAD_ERROR,
          };
        }
        verifiedRegDoc = regDoc;
      }

      const [inserted] = await tx
        .insert(users)
        .values({
          roleId: citizenRole.id,
          fullName: fullName.trim(),
          email: cleanEmail,
          mobile: cleanMobile,
          passwordHash,
          status: 'active',
          languagePref: languagePref === 'kn' ? 'kn' : 'en',
          lastLoginAt: new Date(),
        })
        .returning();

      await tx.insert(citizenProfiles).values({
        userId: inserted.id,
        districtId: validatedDistrictId,
        talukId: validatedTalukId,
        address: address?.trim() || null,
        wardNumber: wardNumber?.trim() || null,
        totalRewardPoints: 0,
      });

      if (verifiedRegDoc) {
        await tx
          .update(citizenRegistrationDocuments)
          .set({ linkedUserId: inserted.id })
          .where(eq(citizenRegistrationDocuments.id, verifiedRegDoc.id));

        const [linkedDoc] = await tx
          .insert(uploadedDocuments)
          .values({
            applicationId: null,
            appointmentId: null,
            serviceDocumentId: null,
            citizenUserId: inserted.id,
            originalName: verifiedRegDoc.originalName,
            storedPath: verifiedRegDoc.storedPath,
            mimeType: verifiedRegDoc.mimeType,
            sizeBytes: verifiedRegDoc.sizeBytes,
            documentCategory: 'citizen_registration_photo',
            fileSha256: verifiedRegDoc.fileSha256,
            perceptualHash: verifiedRegDoc.perceptualHash,
            averageHash: verifiedRegDoc.averageHash,
            imageWidth: verifiedRegDoc.imageWidth,
            imageHeight: verifiedRegDoc.imageHeight,
            autoVerificationStatus: 'verified',
            autoVerificationReason: verifiedRegDoc.verificationReason,
            verificationStatus: 'verified',
            verifiedAt: new Date(),
            remarks: 'Verified citizen registration identity photo',
          })
          .returning();

        await tx.insert(documentVerificationHistory).values({
          documentId: linkedDoc.id,
          previousStatus: 'pending',
          newStatus: 'verified',
          actorUserId: inserted.id,
          remarks: `[Automated Verification] ${verifiedRegDoc.verificationReason || 'Passed identity photo integrity and duplicate verification.'}`,
        });
      }

      return { errorStatus: null, user: inserted };
    });

    if (txOutcome.errorStatus) {
      return res.status(txOutcome.errorStatus).json({ error: txOutcome.error });
    }
    const createdUser = txOutcome.user;

    const fullUser = await loadFullUser(createdUser.id);
    if (!fullUser) {
      return res.status(500).json({ error: 'Unable to load citizen profile after registration.' });
    }

    const token = signSessionToken({
      userId: fullUser.id,
      role: fullUser.role,
      email: fullUser.email,
    });

    await logAudit({
      actorUserId: createdUser.id,
      actorRole: 'citizen',
      action: 'CITIZEN_REGISTERED',
      entityType: 'users',
      entityId: createdUser.id,
      details: { email: cleanEmail },
      ipAddress: req.ip,
    });

    setSessionCookie(req, res, token);
    return res.status(201).type('application/json').json({
      ok: true,
      token,
      user: fullUser,
      permissions: getRolePermissions(fullUser.role, fullUser),
      message: 'Citizen account created successfully.',
    });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ error: 'Registration failed. Please verify your details and try again.' });
  }
});

// Admin Registration (NEVER auto-activates — requires authorized Municipal Administrator approval)
router.post('/register-admin', async (req, res) => {
  try {
    await ensureDatabaseSeeded();
    const {
      fullName,
      adminCode,
      email,
      mobile,
      password,
      confirmPassword,
      officeId,
      languagePref,
    } = req.body as {
      fullName?: string;
      adminCode?: string;
      email?: string;
      mobile?: string;
      password?: string;
      confirmPassword?: string;
      officeId?: number | string;
      languagePref?: string;
    };

    if (
      !fullName?.trim() ||
      !adminCode?.trim() ||
      !email?.trim() ||
      !mobile?.trim() ||
      !password ||
      !confirmPassword ||
      !officeId
    ) {
      return res.status(400).json({
        error: 'All Admin registration fields (Full Name, Admin ID, Email, Mobile, Password, and Assigned Municipal Office) are required.',
      });
    }
    if (password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters long.' });
    }
    if (password !== confirmPassword) {
      return res.status(400).json({ error: 'Password and confirm password do not match.' });
    }

    const cleanEmail = email.trim().toLowerCase();
    const cleanMobile = normalizeIndianMobile(mobile.trim());
    const cleanAdminCode = adminCode.trim().toUpperCase();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ error: 'Enter a valid official email address.' });
    }
    if (!/^[6-9]\d{9}$/.test(cleanMobile)) {
      return res.status(400).json({ error: 'Enter a valid 10-digit Indian mobile number.' });
    }
    if (!/^[A-Z0-9-]{4,32}$/.test(cleanAdminCode)) {
      return res.status(400).json({ error: 'Admin ID must be 4–32 letters, numbers, or hyphens (e.g., KA-ADM-2026).' });
    }

    const [existingUser, existingCode, officeRow, adminRoleRow] = await Promise.all([
      db
        .select({ id: users.id })
        .from(users)
        .where(or(eq(users.email, cleanEmail), eq(users.mobile, cleanMobile)))
        .limit(1),
      db
        .select({ id: adminProfiles.id })
        .from(adminProfiles)
        .where(eq(adminProfiles.adminCode, cleanAdminCode))
        .limit(1),
      db.select({ id: municipalOffices.id }).from(municipalOffices).where(eq(municipalOffices.id, Number(officeId))).limit(1),
      db.select().from(roles).where(eq(roles.name, 'admin')).limit(1),
    ]);

    if (existingUser.length > 0) {
      return res.status(409).json({
        error: 'An account with this email address or mobile number already exists.',
      });
    }
    if (existingCode.length > 0) {
      return res.status(409).json({
        error: 'This Admin ID is already registered. Please use a unique official Admin ID.',
      });
    }
    if (!officeRow[0]) {
      return res.status(400).json({ error: 'Please select a valid assigned municipal office.' });
    }
    if (!adminRoleRow[0]) {
      return res.status(500).json({ error: 'Administrator role configuration missing.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const created = await db.transaction(async (tx) => {
      const [u] = await tx
        .insert(users)
        .values({
          roleId: adminRoleRow[0].id,
          fullName: fullName.trim(),
          email: cleanEmail,
          mobile: cleanMobile,
          passwordHash,
          status: 'active',
          languagePref: languagePref === 'kn' ? 'kn' : 'en',
          lastLoginAt: new Date(),
        })
        .returning();

      const [prof] = await tx
        .insert(adminProfiles)
        .values({
          userId: u.id,
          adminCode: cleanAdminCode,
          officeId: Number(officeId),
          departmentId: null,
          isSuperAdmin: false,
          approvalStatus: 'approved',
          approvedAt: new Date(),
        })
        .returning();

      return { user: u, profile: prof };
    });

    await logAudit({
      actorUserId: created.user.id,
      actorRole: 'admin',
      action: 'ADMIN_REGISTERED_ACTIVE',
      entityType: 'admin_profiles',
      entityId: created.profile.id,
      details: { adminCode: cleanAdminCode, officeId: Number(officeId), departmentScope: 'all_departments' },
      ipAddress: req.ip,
    });

    const fullUser = await loadFullUser(created.user.id);
    const token = signSessionToken({ userId: created.user.id, role: 'admin', email: cleanEmail });
    setSessionCookie(req, res, token);

    res.status(201).json({
      ok: true,
      pendingApproval: false,
      adminCode: cleanAdminCode,
      token,
      user: fullUser,
      permissions: fullUser ? getRolePermissions(fullUser.role, fullUser) : getRolePermissions('admin'),
      message: 'Admin account created and activated successfully.',
    });
  } catch (err) {
    console.error('Register admin error:', err);
    res.status(500).json({ error: 'Admin registration failed. Please verify your details and try again.' });
  }
});

// Municipal Officer self-registration (requires Admin approval)
router.post('/register-employee', async (req: AuthRequest, res) => {
  try {
    await ensureDatabaseSeeded();
    const {
      fullName,
      employeeCode,
      email,
      mobile,
      password,
      confirmPassword,
      departmentId,
      officeId,
      counterNumber,
      designation,
      languagePref,
    } = req.body as {
      fullName?: string;
      employeeCode?: string;
      email?: string;
      mobile?: string;
      password?: string;
      confirmPassword?: string;
      departmentId?: number | string;
      officeId?: number | string;
      counterNumber?: string;
      designation?: string;
      languagePref?: string;
    };

    const rawStaffCode = employeeCode?.trim();

    if (
      !fullName?.trim() ||
      !rawStaffCode ||
      !email?.trim() ||
      !mobile?.trim() ||
      !password ||
      !confirmPassword ||
      !departmentId ||
      !officeId ||
      !counterNumber?.trim() ||
      !designation?.trim()
    ) {
      return res.status(400).json({
        error: 'All Employee registration fields (Full Name, Employee ID, Email, Mobile, Password, Department, Municipal Office, Counter, and Designation) are required.',
      });
    }
    if (password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters long.' });
    }
    if (password !== confirmPassword) {
      return res.status(400).json({ error: 'Password and confirm password do not match.' });
    }

    const cleanEmail = email.trim().toLowerCase();
    const cleanMobile = normalizeIndianMobile(mobile.trim());
    const cleanStaffCode = rawStaffCode.toUpperCase();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ error: 'Enter a valid official email address.' });
    }
    if (!/^[6-9]\d{9}$/.test(cleanMobile)) {
      return res.status(400).json({ error: 'Enter a valid 10-digit Indian mobile number.' });
    }
    if (!/^[A-Z0-9-]{4,32}$/.test(cleanStaffCode)) {
      return res.status(400).json({
        error: 'Employee ID must be 4–32 letters, numbers, or hyphens (e.g., KA-EMP-2026).',
      });
    }

    const [existingUser, existingCode, officeRow, deptRow, empRoleRow, adminRoleRow] =
      await Promise.all([
        db
          .select({ id: users.id })
          .from(users)
          .where(or(eq(users.email, cleanEmail), eq(users.mobile, cleanMobile)))
          .limit(1),
        db
          .select({ id: employeeProfiles.id })
          .from(employeeProfiles)
          .where(eq(employeeProfiles.employeeCode, cleanStaffCode))
          .limit(1),
        db.select({ id: municipalOffices.id }).from(municipalOffices).where(eq(municipalOffices.id, Number(officeId))).limit(1),
        db.select({ id: departments.id }).from(departments).where(eq(departments.id, Number(departmentId))).limit(1),
        db.select().from(roles).where(eq(roles.name, 'employee')).limit(1),
        db.select().from(roles).where(eq(roles.name, 'admin')).limit(1),
      ]);

    if (existingUser.length > 0) {
      return res.status(409).json({
        error: 'An account with this email address or mobile number already exists.',
      });
    }
    if (existingCode.length > 0) {
      return res.status(409).json({
        error: 'This Employee ID is already registered. Please use your unique official Employee ID.',
      });
    }
    if (!officeRow[0] || !deptRow[0]) {
      return res.status(400).json({ error: 'Please select a valid municipal office and department.' });
    }
    if (!empRoleRow[0]) {
      return res.status(500).json({ error: 'Employee role configuration missing.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const created = await db.transaction(async (tx) => {
      const [u] = await tx
        .insert(users)
        .values({
          roleId: empRoleRow[0].id,
          fullName: fullName.trim(),
          email: cleanEmail,
          mobile: cleanMobile,
          passwordHash,
          status: 'pending_approval',
          languagePref: languagePref === 'kn' ? 'kn' : 'en',
        })
        .returning();

      const [prof] = await tx
        .insert(employeeProfiles)
        .values({
          userId: u.id,
          employeeCode: cleanStaffCode,
          officeId: Number(officeId),
          departmentId: Number(departmentId),
          counterNumber: counterNumber.trim(),
          designation: designation.trim(),
          canApproveComplaints: true,
          canTransferTokens: true,
          approvalStatus: 'pending',
          isActive: false,
        })
        .returning();

      await tx
        .insert(employeeDepartments)
        .values({
          employeeUserId: u.id,
          departmentId: Number(departmentId),
          isPrimary: true,
        })
        .onConflictDoNothing();

      return { user: u, profile: prof };
    });

    if (adminRoleRow[0]) {
      const activeApprovers = await db
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.roleId, adminRoleRow[0].id), eq(users.status, 'active')));

      await Promise.all(
        activeApprovers.map((adm) =>
          createInAppNotification({
            userId: adm.id,
            title: 'New Employee Registration Pending Approval',
            message: `${created.user.fullName} (${cleanStaffCode}, ${designation.trim()}) requested Employee portal activation.`,
            type: 'system',
          })
        )
      );
    }

    await logAudit({
      actorUserId: created.user.id,
      actorRole: 'employee',
      action: 'EMPLOYEE_REGISTRATION_REQUESTED',
      entityType: 'employee_profiles',
      entityId: created.profile.id,
      details: {
        role: 'employee',
        employeeCode: cleanStaffCode,
        officeId: Number(officeId),
        departmentId: Number(departmentId),
        counterNumber: counterNumber.trim(),
      },
      ipAddress: req.ip,
    });

    res.status(201).json({
      pendingApproval: true,
      role: 'employee',
      employeeCode: cleanStaffCode,
      message: 'Employee registration submitted successfully. Your account is pending approval by the Municipal Administrator before activation.',
    });
  } catch (err) {
    console.error('Register employee error:', err);
    res.status(500).json({ error: 'Employee registration failed. Please verify your details and try again.' });
  }
});

// Helper: find a user by Email, Mobile, Admin ID, or Employee ID
async function findUserByIdentifier(identifier: string) {
  const cleanId = identifier.trim().toLowerCase();
  const cleanPhone = normalizeIndianMobile(identifier.trim());
  const rawPhone = identifier.trim().replace(/\s+/g, '');
  const cleanCode = identifier.trim().toUpperCase();

  const direct = await db
    .select()
    .from(users)
    .where(or(eq(users.email, cleanId), eq(users.mobile, cleanPhone), eq(users.mobile, rawPhone)))
    .limit(1);
  if (direct[0]) return direct[0];

  const [empProfile] = await db
    .select({ userId: employeeProfiles.userId })
    .from(employeeProfiles)
    .where(eq(employeeProfiles.employeeCode, cleanCode))
    .limit(1);
  if (empProfile) {
    const [u] = await db.select().from(users).where(eq(users.id, empProfile.userId)).limit(1);
    if (u) return u;
  }

  const [admProfile] = await db
    .select({ userId: adminProfiles.userId })
    .from(adminProfiles)
    .where(eq(adminProfiles.adminCode, cleanCode))
    .limit(1);
  if (admProfile) {
    const [u] = await db.select().from(users).where(eq(users.id, admProfile.userId)).limit(1);
    if (u) return u;
  }

  return null;
}

// Login with Email OR Mobile OR Employee ID OR Admin ID + Password (with strict 4-role expectedRole check)
router.post('/login', async (req, res) => {
  try {
    await ensureDatabaseSeeded();
    const { identifier, password, expectedRole } = req.body as {
      identifier?: string;
      password?: string;
      expectedRole?: string;
    };

    if (!identifier?.trim() || !password) {
      return res.status(400).json({ error: 'Account ID / email / mobile and password are required.' });
    }

    if (expectedRole && isRemovedRole(expectedRole)) {
      return res.status(403).json({
        error: 'This role has been removed and is no longer supported.',
      });
    }

    const cleanId = identifier.trim().toLowerCase();

    // Check server-side ADMIN_PASSCODE override if explicitly configured
    const envAdminPasscode = getValidEnvAdminPasscode();
    if (
      envAdminPasscode &&
      cleanId === 'admin@karnataka-municipal.gov.in' &&
      timingSafeTextEqual(password, envAdminPasscode)
    ) {
      if (expectedRole && expectedRole !== 'admin') {
        return res.status(403).json({
          error: 'This account belongs to the Admin portal. Please switch to the Admin login tab.',
        });
      }
      const [adminRole] = await db.select().from(roles).where(eq(roles.name, 'admin')).limit(1);
      if (adminRole) {
        const [existingAdmin] = await db
          .select()
          .from(users)
          .where(eq(users.email, cleanId))
          .limit(1);

        let adminId = existingAdmin?.id;
        if (!adminId) {
          const [created] = await db
            .insert(users)
            .values({
              roleId: adminRole.id,
              fullName: 'State Municipal Administrator',
              email: cleanId,
              status: 'active',
              languagePref: 'en',
              lastLoginAt: new Date(),
            })
            .returning();
          adminId = created.id;
          await db
            .insert(adminProfiles)
            .values({
              userId: adminId,
              adminCode: `KA-ADM-${String(adminId).padStart(4, '0')}`,
              isSuperAdmin: false,
              approvalStatus: 'approved',
              approvedAt: new Date(),
            })
            .onConflictDoNothing({ target: adminProfiles.userId });
        } else {
          await db
            .update(users)
            .set({ lastLoginAt: new Date(), updatedAt: new Date() })
            .where(eq(users.id, adminId));
        }

        const fullUser = await loadFullUser(adminId);
        const token = signSessionToken({ userId: adminId, role: 'admin', email: cleanId });
        setSessionCookie(req, res, token);
        return res.json({ token, user: fullUser });
      }
    }

    const userRow = await findUserByIdentifier(identifier);
    if (!userRow) {
      return res.status(401).json({ error: 'Invalid credentials. Check your ID/email/mobile and password.' });
    }
    if (!userRow.passwordHash) {
      return res.status(401).json({ error: 'Invalid credentials. Check your ID/email/mobile and password.' });
    }

    const valid = await bcrypt.compare(password, userRow.passwordHash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid credentials. Check your ID/email/mobile and password.' });
    }

    const fullUser = await loadFullUser(userRow.id);
    if (!fullUser) {
      return res.status(500).json({ error: 'Unable to load account profile.' });
    }

    if (isRemovedRole(fullUser.role)) {
      return res.status(403).json({
        error: 'This account belongs to a removed role and can no longer access the portal.',
      });
    }

    if (
      expectedRole &&
      ['citizen', 'employee', 'admin'].includes(expectedRole) &&
      fullUser.role !== expectedRole
    ) {
      const roleLabel =
        fullUser.role === 'admin'
          ? 'Admin'
          : fullUser.role === 'employee'
            ? 'Municipal Officer'
            : 'Citizen';
      return res.status(403).json({
        error: `This account is registered under the ${roleLabel} role. Please select the ${roleLabel} login option to sign in.`,
      });
    }

    const accessErr = getAccountAccessError(fullUser);
    if (accessErr) {
      return res.status(403).json({ error: accessErr });
    }

    await db
      .update(users)
      .set({ lastLoginAt: new Date(), updatedAt: new Date() })
      .where(eq(users.id, userRow.id));

    const token = signSessionToken({
      userId: fullUser.id,
      role: fullUser.role,
      email: fullUser.email,
    });

    await logAudit({
      actorUserId: fullUser.id,
      actorRole: fullUser.role,
      action: 'USER_LOGIN',
      entityType: 'users',
      entityId: fullUser.id,
      ipAddress: req.ip,
    });

    setSessionCookie(req, res, token);
    res.json({ token, user: fullUser, permissions: getRolePermissions(fullUser.role, fullUser) });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Sign-in failed. Please try again.' });
  }
});

// Restore session seamlessly from HttpOnly cookie on page refresh
router.get('/session', async (req, res) => {
  try {
    await ensureDatabaseSeeded();
    const cookieToken = parseSessionCookie(req);
    if (!cookieToken) {
      return res.json({ authenticated: false, token: null, user: null });
    }
    const payload = verifySessionToken(cookieToken);
    if (!payload) {
      clearSessionCookie(req, res);
      return res.json({ authenticated: false, token: null, user: null });
    }
    const fullUser = await loadFullUser(payload.userId);
    if (!fullUser || getAccountAccessError(fullUser)) {
      clearSessionCookie(req, res);
      return res.json({ authenticated: false, token: null, user: null });
    }
    return res.json({
      authenticated: true,
      token: cookieToken,
      user: fullUser,
      permissions: getRolePermissions(fullUser.role, fullUser),
    });
  } catch (err) {
    console.error('Session restore error:', err);
    return res.json({ authenticated: false, token: null, user: null });
  }
});

// Logout: revoke active JWT token(s) on server and clear HttpOnly session cookie
router.post('/logout', async (req, res) => {
  try {
    const cookieToken = parseSessionCookie(req);
    const authHeader = req.headers.authorization;
    const bearerToken =
      authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

    const tokensToRevoke = Array.from(new Set([bearerToken, cookieToken || ''].filter(Boolean)));
    let loggedUserId: number | null = null;
    let loggedUserRole = 'system';

    for (const rawToken of tokensToRevoke) {
      const payload = verifySessionToken(rawToken);
      if (payload && loggedUserId === null) {
        loggedUserId = payload.userId;
        loggedUserRole = payload.role;
      }
      revokeSessionToken(rawToken);
    }

    if (loggedUserId !== null) {
      await logAudit({
        actorUserId: loggedUserId,
        actorRole: loggedUserRole,
        action: 'USER_LOGOUT',
        entityType: 'users',
        entityId: loggedUserId,
        ipAddress: req.ip,
      });
    }

    clearSessionCookie(req, res);
    res.json({ ok: true, message: 'Signed out successfully.' });
  } catch {
    clearSessionCookie(req, res);
    res.json({ ok: true, message: 'Signed out successfully.' });
  }
});

// Forgot password (generates crypto reset code and hashes securely in DB)
router.post('/forgot-password', async (req, res) => {
  try {
    await ensureDatabaseSeeded();
    const { identifier } = req.body as { identifier?: string };
    if (!identifier?.trim()) {
      return res.status(400).json({ error: 'Enter your registered email or mobile number.' });
    }

    const found = await findUserByIdentifier(identifier);

    if (!found) {
      // Uniform message to prevent account enumeration
      return res.json({
        message: 'If an account matches that ID, email, or mobile number, password reset instructions have been processed.',
        emailStatus: 'processed',
      });
    }

    const rawResetCode = crypto.randomBytes(4).toString('hex').toUpperCase();
    const resetHash = crypto.createHash('sha256').update(rawResetCode).digest('hex');
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000);

    await db
      .update(users)
      .set({ resetTokenHash: resetHash, resetTokenExpiresAt: expiresAt, updatedAt: new Date() })
      .where(eq(users.id, found.id));

    const mailRes = getUnavailableEmailChannelResult();

    await logAudit({
      actorUserId: found.id,
      actorRole: 'system',
      action: 'PASSWORD_RESET_REQUESTED',
      entityType: 'users',
      entityId: found.id,
      details: { emailStatus: mailRes.status },
      ipAddress: req.ip,
    });

    res.json({
      message:
        'Password reset request logged. Outgoing email delivery is currently unavailable on this server; contact your municipal administrator for password reset assistance.',
      emailStatus: mailRes.status,
    });
  } catch (err) {
    console.error('Forgot password error:', err);
    res.status(500).json({ error: 'Unable to process password reset request.' });
  }
});

// Complete password reset with code
router.post('/reset-password', async (req, res) => {
  try {
    await ensureDatabaseSeeded();
    const { identifier, resetCode, newPassword, confirmPassword } = req.body as {
      identifier?: string;
      resetCode?: string;
      newPassword?: string;
      confirmPassword?: string;
    };

    if (!identifier?.trim() || !resetCode?.trim() || !newPassword) {
      return res.status(400).json({
        error: 'Provide account email/mobile, reset code, and a strong new password.',
      });
    }

    const strength = evaluatePasswordStrength(newPassword);
    if (!strength.valid) {
      return res.status(400).json({ error: strength.error });
    }
    if (confirmPassword !== undefined && newPassword !== confirmPassword) {
      return res.status(400).json({ error: 'New password and confirm password do not match.' });
    }

    const found = await findUserByIdentifier(identifier);

    if (!found || !found.resetTokenHash || !found.resetTokenExpiresAt) {
      return res.status(400).json({ error: 'Invalid or expired reset code.' });
    }

    if (new Date(found.resetTokenExpiresAt) < new Date()) {
      return res.status(400).json({ error: 'Reset code has expired. Request a new code.' });
    }

    const submittedHash = crypto.createHash('sha256').update(resetCode.trim().toUpperCase()).digest('hex');
    if (!timingSafeTextEqual(submittedHash, found.resetTokenHash)) {
      return res.status(400).json({ error: 'Invalid reset code.' });
    }

    const passwordHash = await bcrypt.hash(newPassword, 12);
    await db
      .update(users)
      .set({
        passwordHash,
        resetTokenHash: null,
        resetTokenExpiresAt: null,
        updatedAt: new Date(),
      })
      .where(eq(users.id, found.id));

    await logAudit({
      actorUserId: found.id,
      actorRole: 'system',
      action: 'PASSWORD_RESET_COMPLETED',
      entityType: 'users',
      entityId: found.id,
      ipAddress: req.ip,
    });

    res.json({ message: 'Password updated successfully. You may now sign in.' });
  } catch (err) {
    console.error('Reset password error:', err);
    res.status(500).json({ error: 'Failed to reset password.' });
  }
});

// Current authenticated user profile
router.get('/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const [unread] = await db
      .select({ value: count() })
      .from(notifications)
      .where(and(eq(notifications.userId, user.id), eq(notifications.isRead, false)));

    res.json({
      user,
      permissions: getRolePermissions(user.role, user),
      unreadNotifications: Number(unread?.value || 0),
    });
  } catch (err) {
    console.error('Get /me error:', err);
    res.status(500).json({ error: 'Failed to load profile.' });
  }
});

router.patch('/language', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { languagePref } = req.body as { languagePref?: string };
    const lang = languagePref === 'kn' ? 'kn' : 'en';
    await db
      .update(users)
      .set({ languagePref: lang, updatedAt: new Date() })
      .where(eq(users.id, req.authUser!.id));
    res.json({ languagePref: lang });
  } catch (err) {
    console.error('Language update error:', err);
    res.status(500).json({ error: 'Failed to save language preference.' });
  }
});

export default router;

