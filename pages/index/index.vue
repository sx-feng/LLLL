<template>
	<view class="content">
		<view class="text-area">
			<text class="title">{{title}}</text>
			<el-button type="primary" @click="showImportDialog">导入商品</el-button>
		</view>
		<ImportTaskDialog :visible.sync="dialogVisible" />
	</view>
</template>

<script>
	import ImportTaskDialog from '@/components/ImportTaskDialog.vue';

	export default {
		components: {
			ImportTaskDialog
		},
		data() {
			return {
				title: '',
				dialogVisible: false,
				dialogTitle: '导入任务',
			};
		},
		methods: {
			resetLog() {
				console.log("resetLog is called");
				// 可以在这里初始化需要重置的状态

			},
			showImportDialog(value) {
				this.dialogVisible = value;
			}
		}
	};
</script>

<style>
	.content {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
	}

	.logo {
		height: 200rpx;
		width: 200rpx;
		margin-top: 200rpx;
		margin-left: auto;
		margin-right: auto;
		margin-bottom: 50rpx;
	}

	.text-area {
		display: flex;
		justify-content: center;
	}

	.title {
		font-size: 36rpx;
		color: #8f8f94;
	}
</style>