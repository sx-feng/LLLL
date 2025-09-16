<template>
	<el-dialog :visible="visible" :title="title" width="65%" :before-close="handleDialogClose" @close="onCloseDialog">
		<div class="dialog-content">
			<!-- 新增导入模式切换 -->
			<div class="mode-switch">
				<el-radio-group v-model="importMode" size="small">
					<el-radio-button label="direct">直接导入</el-radio-button>
					<el-radio-button label="preview">预览后导入</el-radio-button>
				</el-radio-group>
			</div>

			<div class="form-container">
				<el-row :gutter="20" type="flex" align="stretch">
					<!-- 左侧：线程配置 -->
					<el-col :span="16">
						<div class="config-panel">
							<div class="progress-container" v-if="progress > 0">
								<el-progress :percentage="progress"></el-progress>
							</div>

							<el-form label-width="120px">
								<el-form-item label="运行线程数">
									<el-slider v-model="threadCount" :min="1" :max="20" show-input :disabled="importing"
										@change="validateThreadCount"></el-slider>
								</el-form-item>
							</el-form>

							<div class="performance-tip">
								线程数建议值：{{ recommendedThreads }}（根据您的设备性能自动计算）
							</div>
							<div class="thread-warning" v-if="threadCount > recommendedThreads">
								警告：线程数过高可能导致性能问题
							</div>
						</div>
					</el-col>

					<!-- 右侧：文件上传 -->
					<el-col :span="8">
						<div class="file-panel">
							<el-upload class="upload-demo" drag :auto-upload="false" :on-change="handleFileChange"
								:show-file-list="false" accept=".xlsx,.xls,.csv" :disabled="importing">
								<i class="el-icon-upload"></i>
								<div class="el-upload__text">
									将文件拖到此处，或<em>点击上传</em>
								</div>
								<div class="el-upload__tip">只能上传 Excel/CSV 文件</div>
							</el-upload>

							<div class="file-selected" v-if="fileName">
								<el-tag type="success">{{ fileName }}</el-tag>
								<el-button size="mini" @click="previewFile" :loading="previewLoading"
									v-if="importMode === 'preview'">
									预览数据
								</el-button>
								<el-button size="mini" @click="clearFile" :disabled="importing">清除</el-button>
							</div>
						</div>
					</el-col>
				</el-row>

				</el-row>
			</div>

			<!-- 数据预览区域（仅预览模式显示） -->
			<div class="preview-panel" v-if="importMode === 'preview' && previewData.length > 0">
				<h4>数据预览（前10条）</h4>
				<div class="preview-table">
					<table class="el-table">
						<thead>
							<tr>
								<th v-for="(value, key) in previewData[0]" :key="key">{{ key }}</th>
							</tr>
						</thead>
						<tbody>
							<tr v-for="(row, index) in previewData.slice(0, 10)" :key="index">
								<td v-for="(value, key) in row" :key="key">{{ value }}</td>
							</tr>
						</tbody>
					</table>
				</div>
			</div>

			<div class="log-panel" v-if="importStarted">
				<div class="log-header">
					<span>任务状态:</span>
					<span>{{ logStatus }}</span>
				</div>
				<div class="log-stats">
					<div class="stat-item">
						<span>总任务数:</span>
						<span>{{ logData.total }}</span>
					</div>
					<div class="stat-item">
						<span>成功数:</span>
						<span>{{ logData.success }}</span>
					</div>
					<div class="stat-item">
						<span>失败数:</span>
						<span>{{ logData.failed }}</span>
					</div>
					<div class="stat-item">
						<span>当前速度:</span>
						<span>{{ importSpeed }} 条/秒</span>
					</div>
				</div>

				<div class="progress-container" v-if="progress > 0">
					<el-progress :percentage="progress"></el-progress>
				</div>

				<div class="log-area" ref="logArea">
					{{ logContent }}
				</div>
			</div>
		</div>

		<span slot="footer" class="dialog-footer">
			<el-button @click="confirmClose" :disabled="importing">取 消</el-button>
			<el-button type="primary" @click="startImport"
				:disabled="!fileReady || importing || (importMode === 'preview' && previewData.length === 0)">
				{{ importing ? '导入中...' : '开始导入' }}
			</el-button>
		</span>
	</el-dialog>
</template>

<script src="https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js"></script>
<script>
	import * as importTaskDialogLogic from '../src/utils/importTaskDialogLogic.js';

	export default {
		props: {
			visible: Boolean,
			title: {
				type: String,
				default: '批量导入商品'
			},
		},

		data() {
			return {
				// title: this.title || '默认标题',
				dialogVisible: this.visible,
				threadCount: 5, // 默认线程数提高到5
				timeoutSeconds: 10,
				fileReady: false,
				fileName: '',
				fileContent: null,
				importing: false,
				importStarted: false,
				previewLoading: false,
				previewData: [],
				logStatus: '等待开始',
				logData: {
					total: 0,
					success: 0,
					failed: 0
				},
				progress: 0,
				logContent: '',
				excelData: [],
				importMode: 'direct',
				importSpeed: 0,
				startTime: null,
				lastCount: 0,
				speedTimer: null,
				recommendedThreads: 5,
				workerPool: [] // 用于管理Web Worker线程池
			};
		},
		watch: {
			visible(val) {
				this.dialogVisible = val; // 如果父组件的 visible 变化，更新 dialogVisible
			},
			dialogVisible(val) {
				this.$emit('update:visible', val); // 通过 $emit 更新父组件的 visible             
			}
		},
		created() {
			// 根据设备CPU核心数计算推荐线程数
			importTaskDialogLogic.calculateRecommendedThreads(this);
		},
		beforeDestroy() {
			// 清理定时器和worker
			if (this.speedTimer) clearInterval(this.speedTimer);
			importTaskDialogLogic.terminateWorkers(this);
		},
		methods: {
			calculateRecommendedThreads() {
				importTaskDialogLogic.calculateRecommendedThreads(this);
			},
			validateThreadCount() {
				importTaskDialogLogic.validateThreadCount(this);
			},
			showImportDialog() {
				importTaskDialogLogic.showImportDialog(this);
			},
			handleFileChange(file) {
				importTaskDialogLogic.handleFileChange(file, this);
			},
			clearFile() {
				importTaskDialogLogic.clearFile(this);
			},
			parseFileData() {
				importTaskDialogLogic.parseFileData(this);
			},
			previewFile() {
				importTaskDialogLogic.previewFile(this);
			},
			createWorker() {
				return importTaskDialogLogic.createWorker();
			},
			terminateWorkers() {
				importTaskDialogLogic.terminateWorkers(this);
			},
			startImport() {
				importTaskDialogLogic.startImport(this);
			},
			finalizeImport() {
				importTaskDialogLogic.finalizeImport(this);
			},
			handleDialogClose(done) {
				importTaskDialogLogic.handleDialogClose(this, done);
			},
			confirmClose() {
				importTaskDialogLogic.confirmClose(this);
			},
			onCloseDialog() {
				importTaskDialogLogic.onCloseDialog(this);
			},
			resetLog() {
				importTaskDialogLogic.resetLog(this);
			}
		}
	};
</script>

<style scoped>
	::v-deep(.el-upload-dragger) {
		width: 100% !important;
		max-width: 100% !important;
		box-sizing: border-box;
	}

	.dialog-content {
		display: flex;
		flex-direction: column;
		gap: 20px;
		padding-top: 10px;
	}

	/* form 区域整体布局 */
	.form-container {
		margin-top: 10px;
	}

	.file-panel {
		flex-direction: column;
		height: 100%;
		width: 100%;
		gap: 10px;
		min-width: 0;
	}

	.config-panel,
	.file-panel {
		border: 1px solid #ebeef5;       
		border-radius: 4px;
		padding: 16px;
		height: 100%;
		box-sizing: border-box;
		background-color: #fff;
		display: flex;
		flex-direction: column;
		justify-content: space-between;

	}

	.upload-demo {
		width: 100% !important;
		box-sizing: border-box;
	}



	.file-selected {
		margin-top: 10px;
		display: flex;
		align-items: center;
		gap: 10px;
	}

	.performance-tip {
		margin-top: 10px;
		font-size: 12px;
		color: #909399;
	}

	.thread-warning {
		margin-top: 5px;
		font-size: 12px;
		color: #E6A23C;
	}

	.progress-container {
		margin-top: 0;
		margin-bottom: 15px;
	}
	.log-area {
	  height: 180px;
	  overflow-y: auto;
	  white-space: pre-wrap;
	  word-break: break-all;
	  padding: 10px;
	  font-family: monospace;
	  background: #f9f9f9;
	  border: 1px solid #dcdfe6;
	  border-radius: 4px;
	}


</style>