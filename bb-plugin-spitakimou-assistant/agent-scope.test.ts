import test from 'node:test';
import assert from 'node:assert/strict';
import {makePluginAgentConfigurationContext} from '@get-bb/plugin-sdk/testing';
import {projectAgentConfiguration} from './agent-scope.ts';

for(const provider of ['codex','claude-code','pi']) {
  test(`Spitakimou project receives both skills and Mail tool with ${provider}`,()=>{
    const context=makePluginAgentConfigurationContext({project:{id:'proj_5x2rusdkjs',kind:'standard',name:'Renamed project'},provider:{id:provider},environment:{path:'/tmp/another-worktree'}});
    assert.deepEqual(projectAgentConfiguration(context),{tools:['spitakimou_mail_read'],skills:['spitakimou-assistant','spitakimou-content']});
  });
  for(const project of [{id:'proj_personal',kind:'personal' as const},{id:'proj_unrelated',kind:'standard' as const}]) {
    test(`${project.id} receives no Spitakimou skills, instructions or tools with ${provider}`,()=>{
      const context=makePluginAgentConfigurationContext({project:{...project,name:'spitakimou-assistant',gitRemoteUrl:'https://github.com/papas-coder/spitakimou-assistant.git'},provider:{id:provider},environment:{path:'/home/andreas/workspace/spitakimou-assistant'}});
      assert.deepEqual(projectAgentConfiguration(context),{tools:[],skills:[]});
    });
  }
}
