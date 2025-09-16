// importTaskDialogLogic.js
// 顶部添加
import * as XLSX from 'xlsx';



// 计算推荐线程数
export function calculateRecommendedThreads(context) {
  const cpuCores = navigator.hardwareConcurrency || 4;
  context.recommendedThreads = Math.max(1, Math.min(10, cpuCores - 1));
  context.threadCount = context.recommendedThreads;
}

// 验证线程数设置
export function validateThreadCount(context) {
  if (context.threadCount > 15) {
    context.$confirm('您设置的线程数较高，可能会导致浏览器卡顿或系统不稳定，确定要继续吗？', '警告', {
      confirmButtonText: '确定',
      cancelButtonText: '取消',
      type: 'warning'
    }).catch(() => {
      context.threadCount = context.recommendedThreads;
    });
  }
}

// 显示导入对话框
// export function showImportDialog(context) {
// 	console.log('showImportDialog', context);  
// 	  context.dialogVisible = true;
// }
export function showImportDialog(context) {
	 // console.log('showImportDialog', context);  
  context.dialogVisible = true;
  resetLog(context);
}

// 处理文件选择
export function handleFileChange(file, context) {
  if (!file.raw) return;

  const fileTypes = [
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'text/csv'
  ];

  if (fileTypes.indexOf(file.raw.type) === -1) {
    context.$message.error('请上传正确的 Excel 或 CSV 文件');
    return;
  }

  context.fileName = file.name;
  context.fileReady = true;
  context.importStarted = false;
  context.previewData = [];

  const reader = new FileReader();
  reader.onload = (e) => {
    context.fileContent = e.target.result;
    if (context.importMode === 'direct') {
      parseFileData(context);
    }
  };
  reader.readAsArrayBuffer(file.raw);
}

// 清除文件
export function clearFile(context) {
  context.fileName = '';
  context.fileContent = null;
  context.fileReady = false;
  context.previewData = [];
  context.excelData = [];
  context.importStarted = false;
}

// 解析文件数据
export function parseFileData(context) {
  if (!context.fileContent) return;

  try {
    const workbook = XLSX.read(context.fileContent, {
      type: 'array'
    });
    const firstSheetName = workbook.SheetNames[0];
    const worksheet = workbook.Sheets[firstSheetName];

    const jsonData = XLSX.utils.sheet_to_json(worksheet);
    if (jsonData.length === 0) {
      context.$message.warning('文件中没有数据');
      return;
    }

    context.excelData = jsonData;
    context.logData.total = jsonData.length;
    context.importStarted = true;

    if (context.importMode === 'preview') {
      context.previewData = jsonData.slice(0, 10);
    }
  } catch (error) {
    console.error('解析文件出错:', error);
    context.$message.error('文件解析失败，请检查文件格式');
  }
}

// 预览文件
export function previewFile(context) {
  if (!context.fileContent) {
    context.$message.error('请先上传文件');
    return;
  }

  context.previewLoading = true;
  parseFileData(context);
  context.previewLoading = false;
}

// 创建 Web Worker
export function createWorker() {
  const workerCode = `
    self.onmessage = function(e) {
      const { task, timeout } = e.data;
      
      const startTime = Date.now();
      const simulateAPI = () => {
        return new Promise((resolve, reject) => {
          const success = Math.random() > 0.2; // 80%成功率
          const delay = Math.random() * 500 + 100; // 100-600ms延迟
          
          const timeoutId = setTimeout(() => {
            if (success) {
              resolve({ success: true, data: task, index: task.index });
            } else {
              reject({ success: false, error: "数据格式错误", index: task.index });
            }
          }, delay);
          
          setTimeout(() => {
            clearTimeout(timeoutId);
            reject({ success: false, error: "请求超时", index: task.index });
          }, timeout);
        });
      };
      
      simulateAPI().then(result => {
        self.postMessage(result);
      }).catch(error => {
        self.postMessage(error);
      });
    };
  `;

  const blob = new Blob([workerCode], {
    type: 'application/javascript'
  });
  const workerUrl = URL.createObjectURL(blob);
  const worker = new Worker(workerUrl);

  return worker;
}

// 终止所有 worker
export function terminateWorkers(context) {
  context.workerPool.forEach(worker => {
    worker.terminate();
  });
  context.workerPool = [];
}

// 开始导入
export function startImport(context) {
  if (!context.excelData || context.excelData.length === 0) {
    context.$message.error('没有可导入的数据，请先上传文件');
    return;
  }

  context.importing = true;
  context.logStatus = '导入中...';
  context.logData.success = 0;
  context.logData.failed = 0;
  context.logContent = '';
  context.progress = 0;
  context.startTime = Date.now();
  context.lastCount = 0;

  if (context.speedTimer) clearInterval(context.speedTimer);
  context.speedTimer = setInterval(() => {
    const elapsed = (Date.now() - context.startTime) / 1000;
    const imported = context.logData.success + context.logData.failed;
    context.importSpeed = Math.round((imported - context.lastCount) / 0.5);
    context.lastCount = imported;

    context.progress = Math.min(100, (imported / context.logData.total) * 100);
  }, 500);

  terminateWorkers(context);
  for (let i = 0; i < context.threadCount; i++) {
    const worker = createWorker();
    context.workerPool.push(worker);
  }

  const taskQueue = context.excelData.map((item, index) => ({
    ...item,
    index
  }));

  let completedTasks = 0;

  const assignTasks = () => {
    if (taskQueue.length === 0) {
      if (completedTasks >= context.logData.total) {
        finalizeImport(context);
      }
      return;
    }

    context.workerPool.forEach(worker => {
      if (taskQueue.length > 0) {
        const task = taskQueue.shift();
        worker.postMessage({
          task,
          timeout: context.timeoutSeconds * 1000
        });
      }
    });
  };

  context.workerPool.forEach(worker => {
    worker.onmessage = (e) => {
      const result = e.data;
      completedTasks++;

      if (result.success) {
        context.logData.success++;
        context.logContent += `成功: 商品 ${result.data.name || '未命名'} 导入成功\n`;
      } else {
        context.logData.failed++;
        context.logContent +=
          `失败: 商品 ${context.excelData[result.index].name || '未命名'} 导入失败: ${result.error}\n`;
      }
	  // 滚动到底部
	  context.$nextTick(() => {
	    const logEl = context.$refs.logArea;
	    if (logEl) logEl.scrollTop = logEl.scrollHeight;
	  });


      assignTasks();

      if (completedTasks >= context.logData.total) {
        finalizeImport(context);
      }
    };

    worker.onerror = (error) => {
      console.error('Worker error:', error);
      completedTasks++;
      context.logData.failed++;
      assignTasks();
    };
  });

  assignTasks();
}

// 完成导入
export function finalizeImport(context) {
  setTimeout(() => {
    context.importing = false;
    context.logStatus = '导入完成';
    clearInterval(context.speedTimer);
    terminateWorkers(context);

    const successRate = ((context.logData.success / context.logData.total) * 100).toFixed(2);
    context.$message.success(
      `导入完成！成功 ${context.logData.success} 条，失败 ${context.logData.failed} 条，成功率 ${successRate}%`
    );
  }, 500);
}

// 关闭对话框前处理
export function handleDialogClose(context, done) {
  if (context.importing) {
    context.$confirm('导入正在进行中，确定要取消导入并关闭窗口吗？', '提示', {
      confirmButtonText: '确定',
      cancelButtonText: '取消',
      type: 'warning'
    }).then(() => {
      terminateWorkers(context);
      done();
    }).catch(() => {
      // 取消关闭
    });
  } else if (context.fileReady) {
    context.$confirm('您已选择文件但尚未导入，确定要关闭窗口吗？', '提示', {
      confirmButtonText: '确定',
      cancelButtonText: '取消',
      type: 'warning'
    }).then(() => {
      done();
    }).catch(() => {
      // 取消关闭
    });
  } else {
    done();
  }
}

// 关闭对话框
export function confirmClose(context) {
  handleDialogClose(context, () => {
    context.dialogVisible = false;
  });
}

// 关闭对话框时清理
export function onCloseDialog(context) {
  resetLog(context);
  clearFile(context);
  terminateWorkers(context);
}


// 确保 resetLog 被正确定义
export function resetLog(context) {
    console.log('Log has been reset');
    // 这里添加重置逻辑
    context.logData = {
        total: 0,
        success: 0,
        failed: 0
    };
    context.progress = 0;
    context.logContent = '';
    context.importing = false;
    context.logStatus = '等待开始';
    context.importStarted = false;
    context.importSpeed = 0;
    if (context.speedTimer) clearInterval(context.speedTimer);
}

