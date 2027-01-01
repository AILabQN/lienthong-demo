/* =====================================================================
   CSDL Liên thông đơn thuốc quốc gia – SQL Server 2012 trở lên.
   Chạy lại nhiều lần được (idempotent). Ứng dụng tự chạy file này khi khởi động
   (trừ khi DB_AUTO_MIGRATE=0). Có thể chạy tay bằng SSMS trong CSDL riêng của ứng dụng.
   KHÔNG chạy trong CSDL của HIS.
   ===================================================================== */
IF OBJECT_ID(N'dbo.co_so_kcb') IS NULL
CREATE TABLE dbo.co_so_kcb (
  id            INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_co_so_kcb PRIMARY KEY,
  ma_lien_thong NVARCHAR(50)  NOT NULL CONSTRAINT UQ_co_so_ma UNIQUE,
  ma_bhyt       NVARCHAR(5)   NULL,           -- 5 ký tự đầu của mã đơn
  ten           NVARCHAR(500) NULL,
  don_vi_chu_quan NVARCHAR(500) NULL,         -- dòng "SỞ Y TẾ ..." khi in đơn
  so_dien_thoai NVARCHAR(50)  NULL,
  dia_chi       NVARCHAR(500) NULL,
  created_at    DATETIME2(0)  NOT NULL CONSTRAINT DF_co_so_c DEFAULT SYSDATETIME(),
  updated_at    DATETIME2(0)  NOT NULL CONSTRAINT DF_co_so_u DEFAULT SYSDATETIME()
);
GO
/* Cấu hình liên thông quản trị nhập trên giao diện; NULL = dùng giá trị trong .env. app_key mã hóa AES-256-GCM */
IF COL_LENGTH(N'dbo.co_so_kcb', N'truong_ho_ten') IS NULL ALTER TABLE dbo.co_so_kcb ADD truong_ho_ten NVARCHAR(50) NULL;
IF COL_LENGTH(N'dbo.co_so_kcb', N'truong_bhyt') IS NULL ALTER TABLE dbo.co_so_kcb ADD truong_bhyt NVARCHAR(50) NULL;
IF COL_LENGTH(N'dbo.co_so_kcb', N'truong_so_thang') IS NULL ALTER TABLE dbo.co_so_kcb ADD truong_so_thang NVARCHAR(50) NULL;
IF COL_LENGTH(N'dbo.co_so_kcb', N'app_name') IS NULL ALTER TABLE dbo.co_so_kcb ADD app_name NVARCHAR(200) NULL;
IF COL_LENGTH(N'dbo.co_so_kcb', N'app_key') IS NULL ALTER TABLE dbo.co_so_kcb ADD app_key NVARCHAR(MAX) NULL;
GO
IF OBJECT_ID(N'dbo.bac_si') IS NULL
CREATE TABLE dbo.bac_si (
  id                 INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_bac_si PRIMARY KEY,
  co_so_id           INT NOT NULL CONSTRAINT FK_bac_si_cs REFERENCES dbo.co_so_kcb(id),
  ma_nv              NVARCHAR(50)  NULL,      -- mã nhân viên bên HIS (dmnhanvien.manv)
  ma_lien_thong      NVARCHAR(100) NOT NULL,
  ho_ten             NVARCHAR(200) NULL,
  chuc_danh          NVARCHAR(100) NULL,
  trang_thai         NVARCHAR(20)  NOT NULL CONSTRAINT DF_bac_si_tt DEFAULT N'DA_THEM'
                     CONSTRAINT CK_bac_si_tt CHECK (trang_thai IN (N'DA_THEM',N'DA_XOA',N'CHUA_THEM')),
  lan_dang_nhap_cuoi DATETIME2(0)  NULL,
  created_at         DATETIME2(0)  NOT NULL CONSTRAINT DF_bac_si_c DEFAULT SYSDATETIME(),
  updated_at         DATETIME2(0)  NOT NULL CONSTRAINT DF_bac_si_u DEFAULT SYSDATETIME(),
  CONSTRAINT UQ_bac_si UNIQUE (co_so_id, ma_lien_thong)
);
GO
IF OBJECT_ID(N'dbo.benh_nhan') IS NULL
BEGIN
  CREATE TABLE dbo.benh_nhan (
    id                      INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_benh_nhan PRIMARY KEY,
    co_so_id                INT NOT NULL CONSTRAINT FK_benh_nhan_cs REFERENCES dbo.co_so_kcb(id),
    ho_ten                  NVARCHAR(500) NOT NULL,
    ngay_sinh               DATE          NULL,
    gioi_tinh               TINYINT       NULL,   -- 1 chưa rõ, 2 nam, 3 nữ
    ma_dinh_danh_y_te       NVARCHAR(10)  NULL,
    ma_dinh_danh_cong_dan   NVARCHAR(12)  NULL,
    ma_the_bhyt             NVARCHAR(20)  NULL,
    can_nang                DECIMAL(6,2)  NULL,
    dia_chi                 NVARCHAR(500) NULL,
    so_dien_thoai           NVARCHAR(20)  NULL,
    thong_tin_nguoi_giam_ho NVARCHAR(500) NULL,
    created_at              DATETIME2(0)  NOT NULL CONSTRAINT DF_benh_nhan_c DEFAULT SYSDATETIME(),
    updated_at              DATETIME2(0)  NOT NULL CONSTRAINT DF_benh_nhan_u DEFAULT SYSDATETIME()
  );
  CREATE INDEX IX_bn_cccd ON dbo.benh_nhan(co_so_id, ma_dinh_danh_cong_dan);
  CREATE INDEX IX_bn_ddyt ON dbo.benh_nhan(co_so_id, ma_dinh_danh_y_te);
  CREATE INDEX IX_bn_bhyt ON dbo.benh_nhan(co_so_id, ma_the_bhyt);
  CREATE INDEX IX_bn_upd  ON dbo.benh_nhan(co_so_id, updated_at DESC);
END
GO
IF OBJECT_ID(N'dbo.import_lo') IS NULL
CREATE TABLE dbo.import_lo (
  id         INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_import_lo PRIMARY KEY,
  co_so_id   INT NOT NULL CONSTRAINT FK_lo_cs REFERENCES dbo.co_so_kcb(id),
  bac_si_id  INT NOT NULL CONSTRAINT FK_lo_bs REFERENCES dbo.bac_si(id),
  ten_file   NVARCHAR(255) NULL,
  so_don     INT NOT NULL CONSTRAINT DF_lo_sd DEFAULT 0,
  so_hop_le  INT NOT NULL CONSTRAINT DF_lo_hl DEFAULT 0,
  created_at DATETIME2(0) NOT NULL CONSTRAINT DF_lo_c DEFAULT SYSDATETIME()
);
GO
/* Đơn thuốc: chứng từ, lưu bản sao (snapshot) thông tin bệnh nhân tại thời điểm kê */
IF OBJECT_ID(N'dbo.don_thuoc') IS NULL
BEGIN
  CREATE TABLE dbo.don_thuoc (
    id                            INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_don_thuoc PRIMARY KEY,
    ma_don_thuoc                  NVARCHAR(14)  NOT NULL CONSTRAINT UQ_don_thuoc_ma UNIQUE,
    loai_don_thuoc                NVARCHAR(1)   NOT NULL CONSTRAINT CK_dt_loai CHECK (loai_don_thuoc IN (N'c',N'h',N'n',N'y')),
    co_so_id                      INT NOT NULL CONSTRAINT FK_dt_cs REFERENCES dbo.co_so_kcb(id),
    bac_si_id                     INT NOT NULL CONSTRAINT FK_dt_bs REFERENCES dbo.bac_si(id),
    benh_nhan_id                  INT NULL CONSTRAINT FK_dt_bn REFERENCES dbo.benh_nhan(id),
    import_lo_id                  INT NULL CONSTRAINT FK_dt_lo REFERENCES dbo.import_lo(id),
    thay_the_id                   INT NULL CONSTRAINT FK_dt_tt REFERENCES dbo.don_thuoc(id), -- đơn cũ bị đơn này thay thế
    ho_ten_benh_nhan              NVARCHAR(500) NOT NULL,
    ngay_sinh_benh_nhan           DATE          NULL,
    gioi_tinh                     TINYINT       NULL,
    ma_dinh_danh_y_te             NVARCHAR(10)  NULL,
    ma_dinh_danh_cong_dan         NVARCHAR(12)  NULL,
    ma_the_bhyt                   NVARCHAR(20)  NULL,
    can_nang                      DECIMAL(6,2)  NULL,
    dia_chi                       NVARCHAR(500) NULL,
    thong_tin_nguoi_giam_ho       NVARCHAR(500) NULL,
    so_dien_thoai_nguoi_kham_benh NVARCHAR(20)  NULL,
    luu_y                         NVARCHAR(2000) NULL,
    loi_dan                       NVARCHAR(2000) NULL,
    hinh_thuc_dieu_tri            INT NULL,
    ngay_tai_kham                 INT NULL,          -- SỐ NGÀY kể từ ngày kê
    ngay_gio_ke_don               DATETIME2(0) NOT NULL,
    signature                     NVARCHAR(MAX) NULL,
    trang_thai                    NVARCHAR(10) NOT NULL CONSTRAINT DF_dt_tt DEFAULT N'NHAP'
                                  CONSTRAINT CK_dt_tt CHECK (trang_thai IN (N'NHAP',N'DANG_GUI',N'LOI',N'DA_GUI')),
    so_lan_gui                    INT NOT NULL CONSTRAINT DF_dt_slg DEFAULT 0,
    payload_gui                   NVARCHAR(MAX) NULL,
    phan_hoi                      NVARCHAR(MAX) NULL,
    http_status                   INT NULL,
    ngay_gui_thanh_cong           DATETIME2(0) NULL,
    ky_so_luc                     DATETIME2(0) NULL,
    ky_so_serial                  NVARCHAR(100) NULL,
    created_at                    DATETIME2(0) NOT NULL CONSTRAINT DF_dt_c DEFAULT SYSDATETIME(),
    updated_at                    DATETIME2(0) NOT NULL CONSTRAINT DF_dt_u DEFAULT SYSDATETIME()
  );
  CREATE INDEX IX_dt_coso  ON dbo.don_thuoc(co_so_id, ngay_gio_ke_don DESC) INCLUDE (trang_thai, loai_don_thuoc, bac_si_id);
  CREATE INDEX IX_dt_bacsi ON dbo.don_thuoc(bac_si_id, ngay_gio_ke_don DESC) INCLUDE (trang_thai, loai_don_thuoc);
  CREATE INDEX IX_dt_bn    ON dbo.don_thuoc(benh_nhan_id, ngay_gio_ke_don DESC);
  CREATE INDEX IX_dt_lo    ON dbo.don_thuoc(import_lo_id, trang_thai);
END
GO
/* Thông tin chứng thư tại thời điểm ký, để in trên đơn */
IF COL_LENGTH(N'dbo.don_thuoc', N'ky_so_nguoi') IS NULL ALTER TABLE dbo.don_thuoc ADD ky_so_nguoi NVARCHAR(500) NULL;
IF COL_LENGTH(N'dbo.don_thuoc', N'ky_so_to_chuc') IS NULL ALTER TABLE dbo.don_thuoc ADD ky_so_to_chuc NVARCHAR(500) NULL;
GO
/* SHA-256 của dữ liệu đã ký từ xa: nội dung đơn đổi thì chữ ký cũ không dùng được nữa */
IF COL_LENGTH(N'dbo.don_thuoc', N'ky_so_bam') IS NULL ALTER TABLE dbo.don_thuoc ADD ky_so_bam NVARCHAR(64) NULL;
GO
/* Mẫu in đơn: bac_si_id NULL = mẫu chung của cơ sở; có bac_si_id = phần bác sĩ tự cấu hình */
IF OBJECT_ID(N'dbo.mau_in') IS NULL
CREATE TABLE dbo.mau_in (
  id         INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_mau_in PRIMARY KEY,
  co_so_id   INT NOT NULL CONSTRAINT FK_mau_in_cs REFERENCES dbo.co_so_kcb(id),
  bac_si_id  INT NULL CONSTRAINT FK_mau_in_bs REFERENCES dbo.bac_si(id),
  cau_hinh   NVARCHAR(MAX) NOT NULL,   -- JSON
  logo       NVARCHAR(MAX) NULL,       -- data URL PNG/JPEG
  chu_ky     NVARCHAR(MAX) NULL,       -- ảnh chữ ký tay của bác sĩ, data URL PNG/JPEG
  updated_at DATETIME2(0)  NULL,
  CONSTRAINT UQ_mau_in UNIQUE (co_so_id, bac_si_id)
);
GO
IF OBJECT_ID(N'dbo.don_thuoc_chan_doan') IS NULL
BEGIN
  CREATE TABLE dbo.don_thuoc_chan_doan (
    id            INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_dt_cd PRIMARY KEY,
    don_thuoc_id  INT NOT NULL CONSTRAINT FK_cd_dt REFERENCES dbo.don_thuoc(id) ON DELETE CASCADE,
    stt           INT NOT NULL,
    ma_chan_doan  NVARCHAR(20)  NULL,
    ten_chan_doan NVARCHAR(1000) NULL,
    ket_luan      NVARCHAR(2000) NULL
  );
  CREATE INDEX IX_cd_dt ON dbo.don_thuoc_chan_doan(don_thuoc_id, stt);
END
GO
IF OBJECT_ID(N'dbo.don_thuoc_thuoc') IS NULL
BEGIN
  CREATE TABLE dbo.don_thuoc_thuoc (
    id           INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_dt_th PRIMARY KEY,
    don_thuoc_id INT NOT NULL CONSTRAINT FK_th_dt REFERENCES dbo.don_thuoc(id) ON DELETE CASCADE,
    stt          INT NOT NULL,
    ma_noi_bo    NVARCHAR(50)   NULL,   -- mã trong dm_thuoc, không gửi đi
    ma_thuoc     NVARCHAR(50)   NULL,   -- mã do Cục Quản lý Dược cấp, gửi lên API
    biet_duoc    NVARCHAR(1500) NULL,   -- hoạt chất
    ten_thuoc    NVARCHAR(500)  NULL,
    ham_luong    NVARCHAR(1500) NULL,
    don_vi_tinh  NVARCHAR(500)  NULL,
    so_luong     DECIMAL(18,3)  NULL,
    so_ngay      INT            NULL,   -- số ngày sử dụng (TT 26/2025 Điều 6 khoản 6, 8), không gửi đi
    cach_dung    NVARCHAR(500)  NULL
  );
  CREATE INDEX IX_th_dt ON dbo.don_thuoc_thuoc(don_thuoc_id, stt);
END
GO
IF OBJECT_ID(N'dbo.don_thuoc_dot_dung') IS NULL
BEGIN
  CREATE TABLE dbo.don_thuoc_dot_dung (
    id             INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_dt_dot PRIMARY KEY,
    don_thuoc_id   INT NOT NULL CONSTRAINT FK_dot_dt REFERENCES dbo.don_thuoc(id) ON DELETE CASCADE,
    dot            INT NOT NULL,
    tu_ngay        DATE NULL,
    den_ngay       DATE NULL,
    so_thang_thuoc INT NULL
  );
  CREATE INDEX IX_dot_dt ON dbo.don_thuoc_dot_dung(don_thuoc_id, dot);
END
GO
IF OBJECT_ID(N'dbo.phien_lam_viec') IS NULL
CREATE TABLE dbo.phien_lam_viec (
  id         NVARCHAR(64)  NOT NULL CONSTRAINT PK_phien PRIMARY KEY, -- SHA-256 của cookie, không lưu cookie gốc
  loai       NVARCHAR(10)  NOT NULL CONSTRAINT CK_phien_loai CHECK (loai IN (N'CO_SO',N'BAC_SI')),
  co_so_id   INT NOT NULL CONSTRAINT FK_phien_cs REFERENCES dbo.co_so_kcb(id),
  bac_si_id  INT NULL CONSTRAINT FK_phien_bs REFERENCES dbo.bac_si(id),
  token      NVARCHAR(MAX) NOT NULL,                                 -- token quốc gia, mã hóa AES-256-GCM
  het_han    DATETIME2(0)  NOT NULL,
  created_at DATETIME2(0)  NOT NULL CONSTRAINT DF_phien_c DEFAULT SYSDATETIME()
);
GO
IF OBJECT_ID(N'dbo.api_log') IS NULL
BEGIN
  CREATE TABLE dbo.api_log (
    id            INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_api_log PRIMARY KEY,
    thoi_gian     DATETIME2(0)  NOT NULL CONSTRAINT DF_log_tg DEFAULT SYSDATETIME(),
    co_so_id      INT           NULL,
    api           NVARCHAR(50)  NOT NULL,
    method        NVARCHAR(10)  NOT NULL,
    url           NVARCHAR(500) NOT NULL,
    request_body  NVARCHAR(MAX) NULL,
    http_status   INT           NULL,
    response_body NVARCHAR(MAX) NULL,
    loi           NVARCHAR(1000) NULL,
    thoi_luong_ms INT           NULL,
    don_thuoc_id  INT           NULL,
    nguoi_goi     NVARCHAR(150) NULL
  );
  CREATE INDEX IX_log_cs  ON dbo.api_log(co_so_id, id DESC);
  CREATE INDEX IX_log_don ON dbo.api_log(don_thuoc_id);
END
GO
IF OBJECT_ID(N'dbo.don_thuoc_lich_su') IS NULL
BEGIN
  CREATE TABLE dbo.don_thuoc_lich_su (
    id           INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_dt_ls PRIMARY KEY,
    don_thuoc_id INT NOT NULL CONSTRAINT FK_ls_dt REFERENCES dbo.don_thuoc(id) ON DELETE CASCADE,
    thoi_gian    DATETIME2(0)   NOT NULL CONSTRAINT DF_ls_tg DEFAULT SYSDATETIME(),
    hanh_dong    NVARCHAR(30)   NOT NULL, -- TAO, SUA, IMPORT, KY_SO, KY_SO_LOI, GUI_THANH_CONG, GUI_LOI
    nguoi        NVARCHAR(150)  NULL,
    ghi_chu      NVARCHAR(MAX)  NULL,
    api_log_id   INT            NULL
  );
  CREATE INDEX IX_ls_dt ON dbo.don_thuoc_lich_su(don_thuoc_id, id DESC);
END
GO
IF OBJECT_ID(N'dbo.cau_hinh_ky_so') IS NULL
CREATE TABLE dbo.cau_hinh_ky_so (
  co_so_id    INT NOT NULL CONSTRAINT PK_chks PRIMARY KEY CONSTRAINT FK_chks_cs REFERENCES dbo.co_so_kcb(id),
  phuong_thuc NVARCHAR(10) NOT NULL CONSTRAINT DF_chks_pt DEFAULT N'TAT'     CONSTRAINT CK_chks_pt CHECK (phuong_thuc IN (N'TAT',N'PFX',N'THU_CONG',N'TU_XA')),
  bat_buoc    BIT          NOT NULL CONSTRAINT DF_chks_bb DEFAULT 0,
  noi_dung_ky NVARCHAR(10) NOT NULL CONSTRAINT DF_chks_nd DEFAULT N'PAYLOAD' CONSTRAINT CK_chks_nd CHECK (noi_dung_ky IN (N'PAYLOAD',N'MA_DON')),
  thuat_toan  NVARCHAR(10) NOT NULL CONSTRAINT DF_chks_tt DEFAULT N'SHA256'  CONSTRAINT CK_chks_tt CHECK (thuat_toan IN (N'SHA256',N'SHA1')),
  dinh_dang   NVARCHAR(10) NOT NULL CONSTRAINT DF_chks_dd DEFAULT N'BASE64'  CONSTRAINT CK_chks_dd CHECK (dinh_dang IN (N'BASE64',N'JSON')),
  updated_at  DATETIME2(0) NULL
);
GO
/* CSDL tạo từ bản trước chưa có phương thức ký từ xa */
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = N'CK_chks_pt' AND definition NOT LIKE N'%TU_XA%')
BEGIN
  ALTER TABLE dbo.cau_hinh_ky_so DROP CONSTRAINT CK_chks_pt;
  ALTER TABLE dbo.cau_hinh_ky_so ADD CONSTRAINT CK_chks_pt CHECK (phuong_thuc IN (N'TAT',N'PFX',N'THU_CONG',N'TU_XA'));
END
GO
/* Ký số từ xa: tham số nhà cung cấp cấp cho cơ sở, quản trị nhập */
IF OBJECT_ID(N'dbo.ket_noi_ky_so') IS NULL
CREATE TABLE dbo.ket_noi_ky_so (
  id            INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_knks PRIMARY KEY,
  co_so_id      INT NOT NULL CONSTRAINT FK_knks_cs REFERENCES dbo.co_so_kcb(id),
  nha_cung_cap  NVARCHAR(10) NOT NULL CONSTRAINT CK_knks_ncc CHECK (nha_cung_cap IN (N'VNPT',N'VIETTEL')),
  moi_truong    NVARCHAR(10) NOT NULL CONSTRAINT CK_knks_mt CHECK (moi_truong IN (N'THAT',N'THU',N'GIA_LAP')),
  client_id     NVARCHAR(200) NOT NULL,   -- VNPT: sp_id
  client_secret NVARCHAR(MAX) NOT NULL,   -- VNPT: sp_password; mã hóa AES-256-GCM
  profile_id    NVARCHAR(100) NULL,       -- chỉ Viettel
  updated_at    DATETIME2(0) NULL,
  CONSTRAINT UQ_knks UNIQUE (co_so_id, nha_cung_cap)
);
GO
/* Ký số từ xa: tài khoản và chứng thư của từng bác sĩ */
IF OBJECT_ID(N'dbo.tai_khoan_ky_so') IS NULL
CREATE TABLE dbo.tai_khoan_ky_so (
  bac_si_id     INT NOT NULL CONSTRAINT PK_tkks PRIMARY KEY CONSTRAINT FK_tkks_bs REFERENCES dbo.bac_si(id),
  nha_cung_cap  NVARCHAR(10)  NOT NULL,
  user_id       NVARCHAR(50)  NOT NULL,   -- CCCD / mã thuê bao
  credential_id NVARCHAR(200) NOT NULL,   -- VNPT: serial; Viettel: credentialID
  chung_thu     NVARCHAR(MAX) NOT NULL,   -- chứng thư công khai (DER base64), để kiểm tra chữ ký nhận về
  chu_the       NVARCHAR(500) NULL,
  to_chuc_cap   NVARCHAR(500) NULL,
  serial        NVARCHAR(100) NULL,
  hieu_luc_tu   DATETIME2(0)  NULL,
  hieu_luc_den  DATETIME2(0)  NULL,
  updated_at    DATETIME2(0)  NULL
);
GO
/* Giao dịch ký đang chờ bác sĩ xác nhận trên điện thoại */
IF OBJECT_ID(N'dbo.giao_dich_ky') IS NULL
CREATE TABLE dbo.giao_dich_ky (
  id           INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_gdk PRIMARY KEY,
  bac_si_id    INT NOT NULL CONSTRAINT FK_gdk_bs REFERENCES dbo.bac_si(id),
  nha_cung_cap NVARCHAR(10)  NOT NULL,
  ma_giao_dich NVARCHAR(200) NOT NULL,
  du_lieu      NVARCHAR(MAX) NOT NULL,    -- JSON [{id, ma, bam}]
  chung_thu    NVARCHAR(MAX) NOT NULL,
  trang_thai   NVARCHAR(10)  NOT NULL CONSTRAINT DF_gdk_tt DEFAULT N'CHO',  -- CHO, XONG, TU_CHOI, HET_HAN, LOI
  ghi_chu      NVARCHAR(1000) NULL,
  het_han      DATETIME2(0)  NOT NULL,
  created_at   DATETIME2(0)  NOT NULL CONSTRAINT DF_gdk_c DEFAULT SYSDATETIME()
);
GO
IF OBJECT_ID(N'dbo.chung_thu_so') IS NULL
BEGIN
  CREATE TABLE dbo.chung_thu_so (
    id              INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_cts PRIMARY KEY,
    bac_si_id       INT NOT NULL CONSTRAINT FK_cts_bs REFERENCES dbo.bac_si(id),
    ten_file        NVARCHAR(200) NULL,
    pfx_ma_hoa      NVARCHAR(MAX) NOT NULL, -- AES-256-GCM, khóa từ APP_SECRET
    mat_khau_ma_hoa NVARCHAR(MAX) NOT NULL,
    chu_the         NVARCHAR(500) NULL,
    to_chuc_cap     NVARCHAR(500) NULL,
    serial          NVARCHAR(100) NULL,
    thumbprint      NVARCHAR(64)  NULL,
    hieu_luc_tu     DATETIME2(0)  NULL,
    hieu_luc_den    DATETIME2(0)  NULL,
    hoat_dong       BIT NOT NULL CONSTRAINT DF_cts_hd DEFAULT 1,
    created_at      DATETIME2(0)  NOT NULL CONSTRAINT DF_cts_c DEFAULT SYSDATETIME()
  );
  CREATE INDEX IX_cts_bs ON dbo.chung_thu_so(bac_si_id, hoat_dong);
END
GO
IF OBJECT_ID(N'dbo.dm_thuoc') IS NULL
CREATE TABLE dbo.dm_thuoc (
  ma_thuoc           NVARCHAR(50)   NOT NULL CONSTRAINT PK_dm_thuoc PRIMARY KEY, -- mã nội bộ (maview của HIS)
  ma_hh              NVARCHAR(50)   NULL,   -- khóa mahh của HIS (dmthuocvattu)
  ma_quoc_gia        NVARCHAR(20)   NULL,   -- mã do Cục Quản lý Dược cấp, dùng để gửi API
  ten_thuoc          NVARCHAR(500)  NOT NULL,
  biet_duoc          NVARCHAR(1500) NULL,   -- hoạt chất
  ham_luong          NVARCHAR(1500) NULL,
  don_vi_tinh        NVARCHAR(100)  NULL,
  duong_dung         NVARCHAR(200)  NULL,
  quy_cach           NVARCHAR(500)  NULL,
  cach_dung_mac_dinh NVARCHAR(500)  NULL
);
GO
/* Giá để dùng về sau; chưa in trên đơn và không gửi lên hệ thống quốc gia */
IF COL_LENGTH(N'dbo.dm_thuoc', N'gia_dich_vu') IS NULL ALTER TABLE dbo.dm_thuoc ADD gia_dich_vu DECIMAL(18,2) NULL;
IF COL_LENGTH(N'dbo.dm_thuoc', N'gia_bao_hiem') IS NULL ALTER TABLE dbo.dm_thuoc ADD gia_bao_hiem DECIMAL(18,2) NULL;
GO
/* Đơn mẫu của từng bác sĩ. Không chứa thông tin bệnh nhân; đợt dùng lưu theo số ngày, không lưu ngày cụ thể */
IF OBJECT_ID(N'dbo.don_thuoc_mau') IS NULL
CREATE TABLE dbo.don_thuoc_mau (
  id             INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_dtm PRIMARY KEY,
  bac_si_id      INT NOT NULL CONSTRAINT FK_dtm_bs REFERENCES dbo.bac_si(id),
  ten            NVARCHAR(200) NOT NULL,
  ghi_chu        NVARCHAR(500) NULL,      -- đối tượng áp dụng, điều cần kiểm tra
  loai_don_thuoc NVARCHAR(1)   NOT NULL CONSTRAINT CK_dtm_loai CHECK (loai_don_thuoc IN (N'c',N'h',N'n',N'y')),
  noi_dung       NVARCHAR(MAX) NOT NULL,  -- JSON
  created_at     DATETIME2(0)  NOT NULL CONSTRAINT DF_dtm_c DEFAULT SYSDATETIME(),
  updated_at     DATETIME2(0)  NOT NULL CONSTRAINT DF_dtm_u DEFAULT SYSDATETIME(),
  CONSTRAINT UQ_dtm UNIQUE (bac_si_id, ten)
);
GO
IF OBJECT_ID(N'dbo.dm_icd10') IS NULL
CREATE TABLE dbo.dm_icd10 (
  ma  NVARCHAR(20)  NOT NULL CONSTRAINT PK_dm_icd10 PRIMARY KEY,
  ten NVARCHAR(1000) NOT NULL
);
GO
IF OBJECT_ID(N'dbo.dm_hinh_thuc_dieu_tri') IS NULL
CREATE TABLE dbo.dm_hinh_thuc_dieu_tri (
  ma  INT NOT NULL CONSTRAINT PK_dm_htdt PRIMARY KEY,
  ten NVARCHAR(200) NOT NULL
);
GO
/* Dữ liệu khởi tạo – giá trị hình thức điều trị là TẠM, cần đối chiếu với đơn vị vận hành */
IF NOT EXISTS (SELECT 1 FROM dbo.dm_hinh_thuc_dieu_tri)
INSERT INTO dbo.dm_hinh_thuc_dieu_tri(ma, ten) VALUES (1, N'Ngoại trú'), (2, N'Nội trú'), (3, N'Nội trú ban ngày');
GO
/* ICD10 cơ bản để dùng ngay; danh mục đầy đủ nhập bằng Excel ở trang Danh mục > Bệnh ICD10 */
IF NOT EXISTS (SELECT 1 FROM dbo.dm_icd10)
INSERT INTO dbo.dm_icd10(ma, ten) VALUES
 (N'A09', N'Tiêu chảy và viêm dạ dày - ruột do nhiễm trùng'),
 (N'A15', N'Lao hô hấp, có xác nhận về vi khuẩn học và mô học'),
 (N'A16', N'Lao hô hấp, không có xác nhận về vi khuẩn học hoặc mô học'),
 (N'A90', N'Sốt Dengue [Dengue cổ điển]'),
 (N'A91', N'Sốt xuất huyết Dengue'),
 (N'B01', N'Thủy đậu'),
 (N'B02', N'Bệnh zona [nhiễm herpes zoster]'),
 (N'B18.1', N'Viêm gan virus B mạn tính, không có đồng nhiễm viêm gan virus D'),
 (N'B18.2', N'Viêm gan virus C mạn tính'),
 (N'B35', N'Bệnh nấm da'),
 (N'B37', N'Nhiễm nấm candida'),
 (N'B86', N'Bệnh ghẻ'),
 (N'C16', N'U ác của dạ dày'),
 (N'C18', N'U ác của đại tràng'),
 (N'C22', N'U ác của gan và đường mật trong gan'),
 (N'C34', N'U ác của phế quản và phổi'),
 (N'C50', N'U ác của vú'),
 (N'C53', N'U ác của cổ tử cung'),
 (N'C61', N'U ác của tuyến tiền liệt'),
 (N'C73', N'U ác của tuyến giáp'),
 (N'D50', N'Thiếu máu do thiếu sắt'),
 (N'D64.9', N'Thiếu máu, không đặc hiệu'),
 (N'E03.9', N'Suy giáp, không đặc hiệu'),
 (N'E04', N'Bướu không độc khác'),
 (N'E05', N'Nhiễm độc giáp [cường giáp]'),
 (N'E10', N'Bệnh đái tháo đường phụ thuộc insuline'),
 (N'E11', N'Bệnh đái tháo đường không phụ thuộc insuline'),
 (N'E11.9', N'Bệnh đái tháo đường không phụ thuộc insuline, chưa có biến chứng'),
 (N'E66', N'Béo phì'),
 (N'E78', N'Rối loạn chuyển hóa lipoprotein và tình trạng tăng lipid máu khác'),
 (N'E78.0', N'Tăng cholesterol máu thuần khiết'),
 (N'E78.2', N'Tăng lipid máu hỗn hợp'),
 (N'E78.5', N'Tăng lipid máu, không đặc hiệu'),
 (N'E79.0', N'Tăng acid uric máu không có dấu hiệu viêm khớp và bệnh có sạn urat'),
 (N'F20', N'Tâm thần phân liệt'),
 (N'F32', N'Giai đoạn trầm cảm'),
 (N'F41', N'Các rối loạn lo âu khác'),
 (N'F41.1', N'Rối loạn lo âu lan tỏa'),
 (N'F51', N'Rối loạn giấc ngủ không thực tổn'),
 (N'G20', N'Bệnh Parkinson'),
 (N'G40', N'Động kinh'),
 (N'G43', N'Migraine'),
 (N'G44.2', N'Đau đầu do căng thẳng'),
 (N'G47.0', N'Rối loạn vào giấc và duy trì giấc ngủ [mất ngủ]'),
 (N'G51.0', N'Liệt Bell'),
 (N'G56.0', N'Hội chứng ống cổ tay'),
 (N'H00', N'Chắp và lẹo'),
 (N'H10', N'Viêm kết mạc'),
 (N'H25', N'Đục thủy tinh thể người già'),
 (N'H40', N'Glôcôm'),
 (N'H52', N'Tật khúc xạ và rối loạn điều tiết'),
 (N'H60', N'Viêm tai ngoài'),
 (N'H65', N'Viêm tai giữa không nung mủ'),
 (N'H66', N'Viêm tai giữa nung mủ và không đặc hiệu'),
 (N'H81', N'Rối loạn chức năng tiền đình'),
 (N'I10', N'Bệnh lý tăng huyết áp nguyên phát'),
 (N'I11', N'Bệnh tim do tăng huyết áp'),
 (N'I20', N'Cơn đau thắt ngực'),
 (N'I25', N'Bệnh tim thiếu máu cục bộ mạn'),
 (N'I48', N'Rung nhĩ và cuồng nhĩ'),
 (N'I50', N'Suy tim'),
 (N'I63', N'Nhồi máu não'),
 (N'I69', N'Di chứng bệnh mạch máu não'),
 (N'I83', N'Giãn tĩnh mạch chi dưới'),
 (N'J00', N'Viêm mũi họng cấp [cảm thường]'),
 (N'J01', N'Viêm xoang cấp'),
 (N'J02', N'Viêm họng cấp'),
 (N'J02.9', N'Viêm họng cấp, không đặc hiệu'),
 (N'J03', N'Viêm amidan cấp'),
 (N'J04', N'Viêm thanh quản và khí quản cấp'),
 (N'J06', N'Nhiễm trùng đường hô hấp trên cấp ở nhiều vị trí hoặc vị trí không xác định'),
 (N'J10', N'Cúm do virus cúm đã được xác định'),
 (N'J11', N'Cúm, virus không được xác định'),
 (N'J18', N'Viêm phổi, tác nhân không xác định'),
 (N'J20', N'Viêm phế quản cấp'),
 (N'J20.9', N'Viêm phế quản cấp, không đặc hiệu'),
 (N'J21', N'Viêm tiểu phế quản cấp'),
 (N'J30', N'Viêm mũi vận mạch và viêm mũi dị ứng'),
 (N'J31', N'Viêm mũi, viêm mũi họng, viêm họng mạn tính'),
 (N'J32', N'Viêm xoang mạn tính'),
 (N'J35', N'Bệnh mạn tính của amidan và VA'),
 (N'J40', N'Viêm phế quản, không xác định cấp tính hay mạn tính'),
 (N'J44', N'Các bệnh phổi tắc nghẽn mạn tính khác'),
 (N'J45', N'Hen [suyễn]'),
 (N'K02', N'Sâu răng'),
 (N'K04', N'Bệnh tủy và mô quanh chân răng'),
 (N'K05', N'Viêm nướu và bệnh nha chu'),
 (N'K12', N'Viêm miệng và các tổn thương liên quan'),
 (N'K21', N'Bệnh trào ngược dạ dày - thực quản'),
 (N'K25', N'Loét dạ dày'),
 (N'K26', N'Loét tá tràng'),
 (N'K29', N'Viêm dạ dày và tá tràng'),
 (N'K29.7', N'Viêm dạ dày, không đặc hiệu'),
 (N'K30', N'Khó tiêu chức năng'),
 (N'K52', N'Viêm dạ dày - ruột và đại tràng không nhiễm trùng khác'),
 (N'K58', N'Hội chứng ruột kích thích'),
 (N'K59.0', N'Táo bón'),
 (N'K64', N'Trĩ và huyết khối tĩnh mạch quanh hậu môn'),
 (N'K74', N'Gan xơ hóa và xơ gan'),
 (N'K76.0', N'Gan nhiễm mỡ, không phân loại nơi khác'),
 (N'K80', N'Sỏi mật'),
 (N'L01', N'Chốc'),
 (N'L02', N'Áp xe da, nhọt, cụm nhọt'),
 (N'L20', N'Viêm da cơ địa'),
 (N'L23', N'Viêm da tiếp xúc dị ứng'),
 (N'L30', N'Viêm da khác'),
 (N'L40', N'Vảy nến'),
 (N'L50', N'Mày đay'),
 (N'L70', N'Trứng cá'),
 (N'M05', N'Viêm khớp dạng thấp huyết thanh dương tính'),
 (N'M06', N'Viêm khớp dạng thấp khác'),
 (N'M10', N'Gút [thống phong]'),
 (N'M15', N'Thoái hóa đa khớp'),
 (N'M17', N'Thoái hóa khớp gối'),
 (N'M19', N'Thoái hóa khớp khác'),
 (N'M25.5', N'Đau khớp'),
 (N'M47', N'Thoái hóa cột sống'),
 (N'M51', N'Các bệnh đĩa đệm cột sống khác'),
 (N'M54.2', N'Đau vùng cổ gáy'),
 (N'M54.3', N'Đau thần kinh tọa'),
 (N'M54.5', N'Đau cột sống thắt lưng'),
 (N'M75.0', N'Viêm dính bao khớp vai'),
 (N'M79.1', N'Đau cơ'),
 (N'M79.2', N'Đau dây thần kinh và viêm dây thần kinh, không đặc hiệu'),
 (N'M81', N'Loãng xương không kèm gãy xương bệnh lý'),
 (N'N18', N'Bệnh thận mạn'),
 (N'N20', N'Sỏi thận và niệu quản'),
 (N'N30', N'Viêm bàng quang'),
 (N'N39.0', N'Nhiễm trùng hệ tiết niệu, vị trí không xác định'),
 (N'N40', N'Tăng sản tuyến tiền liệt'),
 (N'N76', N'Các viêm khác của âm đạo và âm hộ'),
 (N'N91', N'Vô kinh, thiểu kinh và hiếm kinh'),
 (N'N92', N'Kinh nguyệt quá nhiều, hay xảy ra và không đều'),
 (N'N94.6', N'Thống kinh, không đặc hiệu'),
 (N'N95', N'Các rối loạn mãn kinh và chu mãn kinh khác'),
 (N'R05', N'Ho'),
 (N'R07.4', N'Đau ngực, không đặc hiệu'),
 (N'R10.4', N'Đau bụng không xác định và đau bụng khác'),
 (N'R11', N'Buồn nôn và nôn'),
 (N'R42', N'Chóng mặt và choáng váng'),
 (N'R50.9', N'Sốt, không đặc hiệu'),
 (N'R51', N'Đau đầu'),
 (N'R53', N'Khó chịu và mệt mỏi'),
 (N'T78.4', N'Dị ứng, không đặc hiệu');
GO
-- Mốc dùng gần nhất của từng key bản quyền, để phát hiện vặn lùi đồng hồ
IF OBJECT_ID(N'dbo.ban_quyen_moc') IS NULL
CREATE TABLE dbo.ban_quyen_moc (
  ma_key   VARCHAR(40) NOT NULL CONSTRAINT PK_bqm PRIMARY KEY,
  lan_cuoi DATETIME2(0) NOT NULL
);
GO
