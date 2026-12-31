<?php
namespace App\Models;
use Illuminate\Database\Eloquent\Model;
class ProjectWorkflow extends Model {
    protected $table = 'project_workflows';
    protected $primaryKey = 'project_id';
    public $incrementing = false;
    protected $keyType = 'string';
    public $timestamps = false;
    protected $guarded = [];
    protected function casts(): array { return ['qc_revision_targets' => 'array']; }
}
